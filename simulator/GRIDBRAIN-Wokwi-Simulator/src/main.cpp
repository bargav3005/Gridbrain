/**
 * GRIDBRAIN ESP32-S3 Smart-Grid Simulator Firmware
 * 
 * Hardware Target: ESP32-S3 DevKitC-1 (simulating ESP32-S3 N16R8)
 * 5 Logical Grid Nodes:
 *   1. Hospital         - Critical Load (Highest Priority, Protected)
 *   2. Residential Area - Flexible Load 1 (First to shed)
 *   3. Commercial Area  - Flexible Load 2 (Second to shed)
 *   4. Industrial Area  - High-Demand Load (Third to shed)
 *   5. Solar Farm       - Simulated Generation Source
 * 
 * Features:
 *   - 10 Independent Potentiometers (Current & Voltage for each node)
 *   - 20x4 I2C Character LCD (Central Grid Status, Metrics & Power Balance)
 *   - MAX7219 4-in-1 Dot Matrix Display (Rotating Node Telemetry)
 *   - Dual Daisy-Chained 74HC595 Shift Registers (16-LED Industrial Status Bank)
 *   - Piezo Buzzer Audible Alerts for Critical Conditions
 *   - Deterministic Load-Shedding & Hysteresis Restoration Engine
 *   - High-Frequency Non-Blocking millis() Task Scheduler
 *   - Standardized Machine-Readable JSON Serial Telemetry Stream (115200 baud)
 *   - Interactive Serial Command Parser
 */

#include <Arduino.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <MD_MAX72xx.h>
#include <ArduinoJson.h>

// ============================================================================
// HARDWARE PIN ASSIGNMENTS (ESP32-S3 DevKitC-1)
// ============================================================================

// 10 Potentiometer Analog Inputs (All on ADC1)
#define PIN_HOSP_CUR     1
#define PIN_HOSP_VOLT    2
#define PIN_RESI_CUR     3
#define PIN_RESI_VOLT    4
#define PIN_COMM_CUR     5
#define PIN_COMM_VOLT    6
#define PIN_INDU_CUR     7
#define PIN_INDU_VOLT    8
#define PIN_SOLR_CUR     9
#define PIN_SOLR_VOLT    10

// I2C Bus for 20x4 LCD
#define PIN_I2C_SDA      11
#define PIN_I2C_SCL      12

// SPI Bus for MAX7219 Display
#define PIN_MAX_CLK      13
#define PIN_MAX_DIN      14
#define PIN_MAX_CS       15

// Shift Registers (Dual 74HC595 Daisy-Chain)
#define PIN_SR_DATA      16  // DS
#define PIN_SR_CLK       17  // SHCP
#define PIN_SR_LATCH     18  // STCP

// Audible Alert
#define PIN_BUZZER       21

// ============================================================================
// CONFIGURATION CONSTANTS & OPERATIONAL THRESHOLDS
// ============================================================================

// Engineering Mapping Ranges
static const float ADC_MAX_RAW         = 4095.0f;
static const float CURRENT_MIN_A       = 0.0f;
static const float CURRENT_MAX_A       = 20.0f;
static const float VOLTAGE_MIN_V       = 180.0f;
static const float VOLTAGE_MAX_V       = 260.0f;

// ADC Filtering
static const float ADC_EMA_ALPHA       = 0.25f; // Exponential moving average weight

// Grid Safety Limits
static const float VOLT_WARN_LOW       = 205.0f; // V
static const float VOLT_WARN_HIGH      = 245.0f; // V
static const float VOLT_CRIT_LOW       = 185.0f; // V
static const float VOLT_CRIT_HIGH      = 255.0f; // V
static const float CUR_WARN_HIGH       = 18.5f;  // A

// Restoration & Hysteresis
static const float RESTORATION_MARGIN_W = 150.0f; // W required above demand before restoring
static const uint32_t SHED_DWELL_TIME_MS = 2500;  // ms minimum dwell between state switches

// Task Intervals (ms)
static const uint32_t INTERVAL_INPUT_MS     = 40;   // 25 Hz ADC sampling
static const uint32_t INTERVAL_GRID_LOGIC_MS = 100;  // 10 Hz Grid management logic
static const uint32_t INTERVAL_LCD_REFRESH_MS = 500; // 2 Hz LCD update
static const uint32_t INTERVAL_LCD_PAGE_MS    = 3500; // Page flip every 3.5s
static const uint32_t INTERVAL_MATRIX_PAGE_MS = 2000; // Node cycle every 2.0s
static const uint32_t INTERVAL_TELEMETRY_MS   = 1000; // 1 Hz JSON Telemetry output
static const uint32_t INTERVAL_BUZZER_MS      = 50;   // 20 Hz buzzer pattern sequencer

// ============================================================================
// DATA STRUCTURES & ENUMERATIONS
// ============================================================================

enum NodeStatus {
    STATUS_ONLINE = 0,
    STATUS_WARNING,
    STATUS_FAULT,
    STATUS_ISOLATED
};

enum LoadState {
    LOAD_ON = 0,
    LOAD_SHED
};

enum GridCondition {
    GRID_NORMAL = 0,
    GRID_WARNING,
    GRID_CRITICAL
};

enum NodeIndex {
    NODE_HOSPITAL = 0,
    NODE_RESIDENTIAL = 1,
    NODE_COMMERCIAL = 2,
    NODE_INDUSTRIAL = 3,
    NODE_SOLAR = 4,
    TOTAL_NODES = 5
};

struct GridNode {
    const char* id;
    const char* name;
    bool is_source;
    uint8_t priority_rank; // 1 = Critical, 2 = High, 3 = Medium, 4 = Low (shed first)
    uint8_t pin_cur;
    uint8_t pin_volt;

    // Filtered ADC
    float raw_cur_filtered;
    float raw_volt_filtered;

    // Simulated Inputs
    float requested_current_a;
    float voltage_v;
    float requested_power_w;

    // Controlled State & Outputs
    LoadState load_state;
    float effective_current_a;
    float effective_power_w;

    NodeStatus status;
    bool manual_fault;
    uint32_t last_state_change_ms;
};

// ============================================================================
// GLOBAL STATE & PERIPHERAL OBJECTS
// ============================================================================

LiquidCrystal_I2C lcd(0x27, 20, 4);
MD_MAX72XX mx = MD_MAX72XX(MD_MAX72XX::PAROLA_HW, PIN_MAX_DIN, PIN_MAX_CLK, PIN_MAX_CS, 4);

GridNode nodes[TOTAL_NODES] = {
    { "hospital",    "Hospital",    false, 1, PIN_HOSP_CUR, PIN_HOSP_VOLT, 0.0f, 0.0f, 0.0f, 230.0f, 0.0f, LOAD_ON, 0.0f, 0.0f, STATUS_ONLINE, false, 0 },
    { "residential", "Residential", false, 4, PIN_RESI_CUR, PIN_RESI_VOLT, 0.0f, 0.0f, 0.0f, 230.0f, 0.0f, LOAD_ON, 0.0f, 0.0f, STATUS_ONLINE, false, 0 },
    { "commercial",  "Commercial",  false, 3, PIN_COMM_CUR, PIN_COMM_VOLT, 0.0f, 0.0f, 0.0f, 230.0f, 0.0f, LOAD_ON, 0.0f, 0.0f, STATUS_ONLINE, false, 0 },
    { "industrial",  "Industrial",  false, 2, PIN_INDU_CUR, PIN_INDU_VOLT, 0.0f, 0.0f, 0.0f, 230.0f, 0.0f, LOAD_ON, 0.0f, 0.0f, STATUS_ONLINE, false, 0 },
    { "solar_farm",  "Solar Farm",  true,  0, PIN_SOLR_CUR, PIN_SOLR_VOLT, 0.0f, 0.0f, 0.0f, 240.0f, 0.0f, LOAD_ON, 0.0f, 0.0f, STATUS_ONLINE, false, 0 }
};

// Overall Grid Metrics
GridCondition grid_condition = GRID_NORMAL;
float total_available_gen_w = 0.0f;
float total_requested_load_w = 0.0f;
float total_effective_load_w = 0.0f;
float grid_surplus_w = 0.0f;
float grid_deficit_w = 0.0f;
uint8_t shed_loads_count = 0;
uint8_t active_faults_count = 0;

// Shift Register 16-Bit Word
uint16_t shift_register_word = 0x0000;

// Telemetry Sequence
uint32_t telemetry_sequence = 1;

// LCD & Matrix UI State
uint8_t lcd_page = 0;
uint8_t matrix_node_index = 0;

// Timing Anchors
uint32_t last_input_sample_ms = 0;
uint32_t last_grid_logic_ms   = 0;
uint32_t last_lcd_refresh_ms  = 0;
uint32_t last_lcd_page_ms     = 0;
uint32_t last_matrix_page_ms  = 0;
uint32_t last_telemetry_ms    = 0;
uint32_t last_buzzer_ms       = 0;
uint32_t last_heartbeat_ms    = 0;

bool heartbeat_flag = false;

// Command Line Buffer
char serial_cmd_buffer[64];
uint8_t serial_cmd_idx = 0;

// Forward Declarations
void sampleInputs();
void evaluateGridLogic();
void updateShiftRegisters();
void updateBuzzer();
void updateLcd();
void updateMatrixDisplay();
void emitTelemetry();
void processSerialInput();
void handleCommand(const char* cmd);
const char* gridConditionToString(GridCondition cond);
const char* nodeStatusToString(NodeStatus st);

// ============================================================================
// SETUP FUNCTION
// ============================================================================

void setup() {
    Serial.begin(115200);
    delay(200); // Allow UART to stabilize

    // Initialize Shift Register Pins
    pinMode(PIN_SR_DATA, OUTPUT);
    pinMode(PIN_SR_CLK, OUTPUT);
    pinMode(PIN_SR_LATCH, OUTPUT);
    digitalWrite(PIN_SR_LATCH, LOW);

    // Initialize Buzzer
    pinMode(PIN_BUZZER, OUTPUT);
    digitalWrite(PIN_BUZZER, LOW);

    // Initialize Analog Inputs
    for (int i = 0; i < TOTAL_NODES; i++) {
        pinMode(nodes[i].pin_cur, INPUT);
        pinMode(nodes[i].pin_volt, INPUT);
    }

    // Initialize I2C Bus & LCD
    Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
    lcd.init();
    lcd.backlight();
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("GRIDBRAIN S3 SYSTEM");
    lcd.setCursor(0, 1);
    lcd.print("Smart-Grid Simulator");
    lcd.setCursor(0, 2);
    lcd.print("5 Logical Grid Nodes");
    lcd.setCursor(0, 3);
    lcd.print("Initializing IO...");

    // Initialize MAX7219 Dot Matrix
    mx.begin();
    mx.control(MD_MAX72XX::INTENSITY, 4);
    mx.clear();

    // Initial warm-up analog read
    for (int warm = 0; warm < 10; warm++) {
        for (int i = 0; i < TOTAL_NODES; i++) {
            float c_raw = analogRead(nodes[i].pin_cur);
            float v_raw = analogRead(nodes[i].pin_volt);
            if (warm == 0) {
                nodes[i].raw_cur_filtered = c_raw;
                nodes[i].raw_volt_filtered = v_raw;
            } else {
                nodes[i].raw_cur_filtered = (ADC_EMA_ALPHA * c_raw) + ((1.0f - ADC_EMA_ALPHA) * nodes[i].raw_cur_filtered);
                nodes[i].raw_volt_filtered = (ADC_EMA_ALPHA * v_raw) + ((1.0f - ADC_EMA_ALPHA) * nodes[i].raw_volt_filtered);
            }
        }
        delay(10);
    }

    sampleInputs();
    evaluateGridLogic();
    updateShiftRegisters();

    // Send Boot Announcement as structured JSON
    JsonDocument bootDoc;
    bootDoc["schema_version"] = 1;
    bootDoc["type"] = "system_event";
    bootDoc["source"] = "simulation";
    bootDoc["timestamp_ms"] = millis();
    bootDoc["event"] = "SYSTEM_READY";
    bootDoc["board"] = "ESP32-S3 DevKitC-1 (Simulated ESP32-S3 N16R8 Target)";
    bootDoc["firmware"] = "GRIDBRAIN-v1.0.0";
    bootDoc["nodes_count"] = 5;
    serializeJson(bootDoc, Serial);
    Serial.println();
}

// ============================================================================
// MAIN LOOP - NON-BLOCKING COOPERATIVE SCHEDULER
// ============================================================================

void loop() {
    uint32_t now = millis();

    // Task 1: Sample Analog Inputs with Low-Pass Filtering
    if (now - last_input_sample_ms >= INTERVAL_INPUT_MS) {
        last_input_sample_ms = now;
        sampleInputs();
    }

    // Task 2: Deterministic Smart-Grid Management Logic
    if (now - last_grid_logic_ms >= INTERVAL_GRID_LOGIC_MS) {
        last_grid_logic_ms = now;
        evaluateGridLogic();
        updateShiftRegisters();
    }

    // Task 3: Refresh Central 20x4 LCD Display
    if (now - last_lcd_refresh_ms >= INTERVAL_LCD_REFRESH_MS) {
        last_lcd_refresh_ms = now;
        updateLcd();
    }

    // Task 4: Rotate LCD Display Page
    if (now - last_lcd_page_ms >= INTERVAL_LCD_PAGE_MS) {
        last_lcd_page_ms = now;
        lcd_page = (lcd_page + 1) % 3;
        lcd.clear();
    }

    // Task 5: Rotate MAX7219 Dot Matrix Display Node
    if (now - last_matrix_page_ms >= INTERVAL_MATRIX_PAGE_MS) {
        last_matrix_page_ms = now;
        matrix_node_index = (matrix_node_index + 1) % TOTAL_NODES;
        updateMatrixDisplay();
    }

    // Task 6: Emit Structured JSON Telemetry (1 Hz)
    if (now - last_telemetry_ms >= INTERVAL_TELEMETRY_MS) {
        last_telemetry_ms = now;
        emitTelemetry();
    }

    // Task 7: Buzzer Pattern Execution
    if (now - last_buzzer_ms >= INTERVAL_BUZZER_MS) {
        last_buzzer_ms = now;
        updateBuzzer();
    }

    // Task 8: Heartbeat Toggle (500 ms)
    if (now - last_heartbeat_ms >= 500) {
        last_heartbeat_ms = now;
        heartbeat_flag = !heartbeat_flag;
    }

    // Task 9: Process Interactive Serial Commands
    processSerialInput();
}

// ============================================================================
// INPUT SAMPLING & ENGINEERING CALCULATION
// ============================================================================

void sampleInputs() {
    for (int i = 0; i < TOTAL_NODES; i++) {
        float raw_c = (float)analogRead(nodes[i].pin_cur);
        float raw_v = (float)analogRead(nodes[i].pin_volt);

        // Exponential Moving Average filter to eliminate potentiometer jitter
        nodes[i].raw_cur_filtered = (ADC_EMA_ALPHA * raw_c) + ((1.0f - ADC_EMA_ALPHA) * nodes[i].raw_cur_filtered);
        nodes[i].raw_volt_filtered = (ADC_EMA_ALPHA * raw_v) + ((1.0f - ADC_EMA_ALPHA) * nodes[i].raw_volt_filtered);

        // Linear mapping to physical units
        float cur = nodes[i].raw_cur_filtered * (CURRENT_MAX_A / ADC_MAX_RAW);
        if (cur < 0.05f) cur = 0.0f; // Deadband at lower limit

        float volt = VOLTAGE_MIN_V + (nodes[i].raw_volt_filtered * ((VOLTAGE_MAX_V - VOLTAGE_MIN_V) / ADC_MAX_RAW));

        nodes[i].requested_current_a = cur;
        nodes[i].voltage_v = volt;
        nodes[i].requested_power_w = cur * volt;

        // Health status evaluation
        if (nodes[i].manual_fault) {
            nodes[i].status = STATUS_FAULT;
        } else if (volt < VOLT_CRIT_LOW || volt > VOLT_CRIT_HIGH) {
            nodes[i].status = STATUS_FAULT;
        } else if (volt < VOLT_WARN_LOW || volt > VOLT_WARN_HIGH || cur > CUR_WARN_HIGH) {
            nodes[i].status = STATUS_WARNING;
        } else {
            nodes[i].status = STATUS_ONLINE;
        }
    }
}

// ============================================================================
// GRIDBRAIN DETERMINISTIC SMART-GRID CONTROL LOGIC
// ============================================================================

void evaluateGridLogic() {
    uint32_t now = millis();

    // 1. Calculate Available Generation from Solar Farm
    if (nodes[NODE_SOLAR].status == STATUS_FAULT) {
        total_available_gen_w = 0.0f;
    } else {
        total_available_gen_w = nodes[NODE_SOLAR].requested_power_w;
    }

    // 2. Calculate Total Requested Demand from Load Nodes (Hospital, Resi, Comm, Indu)
    total_requested_load_w = 0.0f;
    for (int i = 0; i < TOTAL_NODES; i++) {
        if (!nodes[i].is_source && nodes[i].status != STATUS_FAULT) {
            total_requested_load_w += nodes[i].requested_power_w;
        }
    }

    // Individual Node Demands
    float req_hosp = (nodes[NODE_HOSPITAL].status != STATUS_FAULT) ? nodes[NODE_HOSPITAL].requested_power_w : 0.0f;
    float req_indu = (nodes[NODE_INDUSTRIAL].status != STATUS_FAULT) ? nodes[NODE_INDUSTRIAL].requested_power_w : 0.0f;
    float req_comm = (nodes[NODE_COMMERCIAL].status != STATUS_FAULT) ? nodes[NODE_COMMERCIAL].requested_power_w : 0.0f;
    float req_resi = (nodes[NODE_RESIDENTIAL].status != STATUS_FAULT) ? nodes[NODE_RESIDENTIAL].requested_power_w : 0.0f;

    // 3. Priority Rules & Load-Shedding Hierarchy
    // Rule 1: Hospital is Critical - Never shed automatically by algorithm
    nodes[NODE_HOSPITAL].load_state = LOAD_ON;

    // Evaluate Shedding Thresholds:
    // Shed Order:
    //   1st shed: Residential (Flexible load)
    //   2nd shed: Commercial (Noncritical load)
    //   3rd shed: Industrial (High-demand load)
    //
    // Reverse Priority for Restoration:
    //   Industrial restored first (highest priority among shed loads)
    //   Then Commercial
    //   Then Residential (lowest priority)

    // Check Industrial Load
    float required_for_indu = req_hosp + req_indu;
    if (nodes[NODE_INDUSTRIAL].load_state == LOAD_ON) {
        if (total_available_gen_w < required_for_indu && total_available_gen_w < (req_hosp + req_indu + req_comm + req_resi)) {
            // Need to shed industrial if capacity cannot even sustain hospital + industrial
            if (total_available_gen_w < required_for_indu) {
                nodes[NODE_INDUSTRIAL].load_state = LOAD_SHED;
                nodes[NODE_INDUSTRIAL].last_state_change_ms = now;
            }
        }
    } else {
        // Can restore industrial only if capacity exceeds requirement by hysteresis margin
        if (total_available_gen_w >= (required_for_indu + RESTORATION_MARGIN_W) &&
            (now - nodes[NODE_INDUSTRIAL].last_state_change_ms >= SHED_DWELL_TIME_MS)) {
            nodes[NODE_INDUSTRIAL].load_state = LOAD_ON;
            nodes[NODE_INDUSTRIAL].last_state_change_ms = now;
        }
    }

    // Check Commercial Load
    float active_indu_w = (nodes[NODE_INDUSTRIAL].load_state == LOAD_ON) ? req_indu : 0.0f;
    float required_for_comm = req_hosp + active_indu_w + req_comm;

    if (nodes[NODE_COMMERCIAL].load_state == LOAD_ON) {
        if (total_available_gen_w < required_for_comm) {
            nodes[NODE_COMMERCIAL].load_state = LOAD_SHED;
            nodes[NODE_COMMERCIAL].last_state_change_ms = now;
        }
    } else {
        if (total_available_gen_w >= (required_for_comm + RESTORATION_MARGIN_W) &&
            (now - nodes[NODE_COMMERCIAL].last_state_change_ms >= SHED_DWELL_TIME_MS)) {
            nodes[NODE_COMMERCIAL].load_state = LOAD_ON;
            nodes[NODE_COMMERCIAL].last_state_change_ms = now;
        }
    }

    // Check Residential Load (First to shed)
    float active_comm_w = (nodes[NODE_COMMERCIAL].load_state == LOAD_ON) ? req_comm : 0.0f;
    float required_for_resi = req_hosp + active_indu_w + active_comm_w + req_resi;

    if (nodes[NODE_RESIDENTIAL].load_state == LOAD_ON) {
        if (total_available_gen_w < required_for_resi) {
            nodes[NODE_RESIDENTIAL].load_state = LOAD_SHED;
            nodes[NODE_RESIDENTIAL].last_state_change_ms = now;
        }
    } else {
        if (total_available_gen_w >= (required_for_resi + RESTORATION_MARGIN_W) &&
            (now - nodes[NODE_RESIDENTIAL].last_state_change_ms >= SHED_DWELL_TIME_MS)) {
            nodes[NODE_RESIDENTIAL].load_state = LOAD_ON;
            nodes[NODE_RESIDENTIAL].last_state_change_ms = now;
        }
    }

    // 4. Compute Effective Currents & Powers
    total_effective_load_w = 0.0f;
    shed_loads_count = 0;
    active_faults_count = 0;

    for (int i = 0; i < TOTAL_NODES; i++) {
        if (nodes[i].status == STATUS_FAULT) {
            active_faults_count++;
        }

        if (nodes[i].is_source) {
            nodes[i].effective_current_a = nodes[i].requested_current_a;
            nodes[i].effective_power_w = nodes[i].requested_power_w;
        } else {
            if (nodes[i].load_state == LOAD_SHED || nodes[i].status == STATUS_FAULT) {
                nodes[i].effective_current_a = 0.0f;
                nodes[i].effective_power_w = 0.0f;
                if (nodes[i].load_state == LOAD_SHED) {
                    shed_loads_count++;
                }
            } else {
                nodes[i].effective_current_a = nodes[i].requested_current_a;
                nodes[i].effective_power_w = nodes[i].requested_power_w;
                total_effective_load_w += nodes[i].effective_power_w;
            }
        }
    }

    // 5. Grid Balance Calculation
    float net = total_available_gen_w - total_effective_load_w;
    if (net >= 0.0f) {
        grid_surplus_w = net;
        grid_deficit_w = 0.0f;
    } else {
        grid_surplus_w = 0.0f;
        grid_deficit_w = -net;
    }

    // 6. Overall Grid Condition Determination
    // Critical if: Deficit remains even after load shedding (i.e. Hospital cannot be served) OR Hospital is in FAULT
    if (total_available_gen_w < req_hosp || nodes[NODE_HOSPITAL].status == STATUS_FAULT) {
        grid_condition = GRID_CRITICAL;
    } else if (shed_loads_count > 0 || active_faults_count > 0 || grid_surplus_w < 200.0f) {
        grid_condition = GRID_WARNING;
    } else {
        grid_condition = GRID_NORMAL;
    }
}

// ============================================================================
// SHIFT REGISTER (74HC595) DRIVER - 16-BIT CONTROL
// ============================================================================

void updateShiftRegisters() {
    uint16_t reg = 0;

    // --- Shift Register 1 (Low Byte: Bits 0..7) -> Load & Priority States ---
    // Q0: Hospital Active
    if (nodes[NODE_HOSPITAL].load_state == LOAD_ON && nodes[NODE_HOSPITAL].status != STATUS_FAULT) reg |= (1 << 0);
    // Q1: Hospital Priority Protection Lock (Always active)
    reg |= (1 << 1);
    // Q2: Residential Active
    if (nodes[NODE_RESIDENTIAL].load_state == LOAD_ON && nodes[NODE_RESIDENTIAL].status != STATUS_FAULT) reg |= (1 << 2);
    // Q3: Residential Shed Indicator
    if (nodes[NODE_RESIDENTIAL].load_state == LOAD_SHED) reg |= (1 << 3);
    // Q4: Commercial Active
    if (nodes[NODE_COMMERCIAL].load_state == LOAD_ON && nodes[NODE_COMMERCIAL].status != STATUS_FAULT) reg |= (1 << 4);
    // Q5: Commercial Shed Indicator
    if (nodes[NODE_COMMERCIAL].load_state == LOAD_SHED) reg |= (1 << 5);
    // Q6: Industrial Active
    if (nodes[NODE_INDUSTRIAL].load_state == LOAD_ON && nodes[NODE_INDUSTRIAL].status != STATUS_FAULT) reg |= (1 << 6);
    // Q7: Industrial Shed Indicator
    if (nodes[NODE_INDUSTRIAL].load_state == LOAD_SHED) reg |= (1 << 7);

    // --- Shift Register 2 (High Byte: Bits 8..15) -> Grid & Health States ---
    // Q0: Solar Generation Online
    if (total_available_gen_w > 50.0f && nodes[NODE_SOLAR].status != STATUS_FAULT) reg |= (1 << 8);
    // Q1: Hospital Fault
    if (nodes[NODE_HOSPITAL].status == STATUS_FAULT) reg |= (1 << 9);
    // Q2: Residential Fault
    if (nodes[NODE_RESIDENTIAL].status == STATUS_FAULT) reg |= (1 << 10);
    // Q3: Commercial Fault
    if (nodes[NODE_COMMERCIAL].status == STATUS_FAULT) reg |= (1 << 11);
    // Q4: Industrial Fault
    if (nodes[NODE_INDUSTRIAL].status == STATUS_FAULT) reg |= (1 << 12);
    // Q5: Grid Warning
    if (grid_condition == GRID_WARNING) reg |= (1 << 13);
    // Q6: Grid Critical
    if (grid_condition == GRID_CRITICAL) reg |= (1 << 14);
    // Q7: System Heartbeat
    if (heartbeat_flag) reg |= (1 << 15);

    shift_register_word = reg;

    // Output to Daisy-Chained 74HC595s
    digitalWrite(PIN_SR_LATCH, LOW);
    // Shift Register 2 (High byte) is clocked in first because it cascades down
    shiftOut(PIN_SR_DATA, PIN_SR_CLK, MSBFIRST, (uint8_t)(reg >> 8));
    // Shift Register 1 (Low byte)
    shiftOut(PIN_SR_DATA, PIN_SR_CLK, MSBFIRST, (uint8_t)(reg & 0xFF));
    digitalWrite(PIN_SR_LATCH, HIGH);
}

// ============================================================================
// AUDIBLE ALERT SEQUENCER
// ============================================================================

void updateBuzzer() {
    static uint32_t buzzer_timer = 0;
    static bool buzzer_on = false;
    uint32_t now = millis();

    if (grid_condition == GRID_CRITICAL) {
        // Rapid pulsing alarm for critical grid deficit: 150ms ON, 150ms OFF
        if (now - buzzer_timer >= 150) {
            buzzer_timer = now;
            buzzer_on = !buzzer_on;
            digitalWrite(PIN_BUZZER, buzzer_on ? HIGH : LOW);
        }
    } else if (active_faults_count > 0) {
        // Slow intermittent warning chirp: 80ms ON, 920ms OFF
        if (buzzer_on && (now - buzzer_timer >= 80)) {
            buzzer_on = false;
            digitalWrite(PIN_BUZZER, LOW);
            buzzer_timer = now;
        } else if (!buzzer_on && (now - buzzer_timer >= 920)) {
            buzzer_on = true;
            digitalWrite(PIN_BUZZER, HIGH);
            buzzer_timer = now;
        }
    } else {
        if (buzzer_on) {
            buzzer_on = false;
            digitalWrite(PIN_BUZZER, LOW);
        }
    }
}

// ============================================================================
// CENTRAL 20x4 I2C LCD DISPLAY PAGES
// ============================================================================

void updateLcd() {
    char buf[32];

    if (lcd_page == 0) {
        // Page 0: Grid Power & Balance Summary
        lcd.setCursor(0, 0);
        snprintf(buf, sizeof(buf), "GRID:%-8s %dShed", gridConditionToString(grid_condition), (int)shed_loads_count);
        lcd.print(buf);

        lcd.setCursor(0, 1);
        snprintf(buf, sizeof(buf), "Gen:%4.0fW  Req:%4.0fW", total_available_gen_w, total_requested_load_w);
        lcd.print(buf);

        lcd.setCursor(0, 2);
        snprintf(buf, sizeof(buf), "Eff:%4.0fW  Sur:%+4.0fW", total_effective_load_w, grid_surplus_w > 0 ? grid_surplus_w : -grid_deficit_w);
        lcd.print(buf);

        lcd.setCursor(0, 3);
        snprintf(buf, sizeof(buf), "Flt:%d  Seq:%-7lu", (int)active_faults_count, (unsigned long)telemetry_sequence);
        lcd.print(buf);

    } else if (lcd_page == 1) {
        // Page 1: Node Load Control Status
        lcd.setCursor(0, 0);
        lcd.print("--- LOAD STATES ----");

        lcd.setCursor(0, 1);
        snprintf(buf, sizeof(buf), "Hosp:%-4s Resi:%-4s",
                 nodes[NODE_HOSPITAL].load_state == LOAD_ON ? "ON" : "SHED",
                 nodes[NODE_RESIDENTIAL].load_state == LOAD_ON ? "ON" : "SHED");
        lcd.print(buf);

        lcd.setCursor(0, 2);
        snprintf(buf, sizeof(buf), "Comm:%-4s Indu:%-4s",
                 nodes[NODE_COMMERCIAL].load_state == LOAD_ON ? "ON" : "SHED",
                 nodes[NODE_INDUSTRIAL].load_state == LOAD_ON ? "ON" : "SHED");
        lcd.print(buf);

        lcd.setCursor(0, 3);
        snprintf(buf, sizeof(buf), "Solar: %4.0fW Active", total_available_gen_w);
        lcd.print(buf);

    } else {
        // Page 2: Node Health & Safety Status
        lcd.setCursor(0, 0);
        lcd.print("--- HEALTH STATUS --");

        lcd.setCursor(0, 1);
        snprintf(buf, sizeof(buf), "H:%-4s R:%-4s C:%-4s",
                 nodeStatusToString(nodes[NODE_HOSPITAL].status),
                 nodeStatusToString(nodes[NODE_RESIDENTIAL].status),
                 nodeStatusToString(nodes[NODE_COMMERCIAL].status));
        lcd.print(buf);

        lcd.setCursor(0, 2);
        snprintf(buf, sizeof(buf), "I:%-4s S:%-4s",
                 nodeStatusToString(nodes[NODE_INDUSTRIAL].status),
                 nodeStatusToString(nodes[NODE_SOLAR].status));
        lcd.print(buf);

        lcd.setCursor(0, 3);
        snprintf(buf, sizeof(buf), "Time: %6.1fs", millis() / 1000.0f);
        lcd.print(buf);
    }
}

// ============================================================================
// MAX7219 4-IN-1 DOT MATRIX DISPLAY ROTATION
// ============================================================================

void printMatrixText(const char* str) {
    mx.clear();
    int col = mx.getColumnCount() - 1;
    while (*str && col >= 0) {
        uint8_t w = mx.setChar(col, *str);
        col -= (w + 1);
        str++;
    }
}

void updateMatrixDisplay() {
    GridNode& n = nodes[matrix_node_index];
    char text[32];

    if (n.status == STATUS_FAULT) {
        snprintf(text, sizeof(text), "%s:FLT", n.name);
    } else if (n.load_state == LOAD_SHED) {
        snprintf(text, sizeof(text), "%s:SHED", n.name);
    } else {
        snprintf(text, sizeof(text), "%c:%.1fA %.0fV", n.name[0], n.requested_current_a, n.voltage_v);
    }

    printMatrixText(text);
}

// ============================================================================
// SERIAL TELEMETRY EMISSION (JSON STREAM)
// ============================================================================

void emitTelemetry() {
    uint32_t now_ms = millis();

    // 1. Emit Node Telemetry for all 5 nodes
    for (int i = 0; i < TOTAL_NODES; i++) {
        JsonDocument doc;
        doc["schema_version"] = 1;
        doc["type"] = "node_telemetry";
        doc["source"] = "simulation";
        doc["timestamp_ms"] = now_ms;
        doc["sequence"] = telemetry_sequence++;
        doc["node_id"] = nodes[i].id;
        doc["requested_current_a"] = serialized(String(nodes[i].requested_current_a, 2));
        doc["current_a"] = serialized(String(nodes[i].effective_current_a, 2));
        doc["voltage_v"] = serialized(String(nodes[i].voltage_v, 1));
        doc["requested_power_w"] = serialized(String(nodes[i].requested_power_w, 1));
        doc["effective_power_w"] = serialized(String(nodes[i].effective_power_w, 1));
        doc["load_state"] = (nodes[i].load_state == LOAD_ON) ? "ON" : "SHED";
        doc["status"] = nodeStatusToString(nodes[i].status);
        doc["provenance"] = "simulated_input";

        serializeJson(doc, Serial);
        Serial.println();
    }

    // 2. Emit System Summary Telemetry
    JsonDocument sumDoc;
    sumDoc["schema_version"] = 1;
    sumDoc["type"] = "system_summary";
    sumDoc["source"] = "simulation";
    sumDoc["timestamp_ms"] = now_ms;
    sumDoc["sequence"] = telemetry_sequence++;
    sumDoc["grid_condition"] = gridConditionToString(grid_condition);
    sumDoc["available_generation_w"] = serialized(String(total_available_gen_w, 1));
    sumDoc["total_requested_demand_w"] = serialized(String(total_requested_load_w, 1));
    sumDoc["total_effective_demand_w"] = serialized(String(total_effective_load_w, 1));
    sumDoc["surplus_w"] = serialized(String(grid_surplus_w, 1));
    sumDoc["deficit_w"] = serialized(String(grid_deficit_w, 1));
    sumDoc["shed_loads_count"] = shed_loads_count;
    sumDoc["active_faults_count"] = active_faults_count;
    sumDoc["alert"] = (grid_condition == GRID_CRITICAL) ? "CRITICAL_DEFICIT" :
                      (grid_condition == GRID_WARNING) ? "LOAD_SHED_ACTIVE" : "NONE";

    serializeJson(sumDoc, Serial);
    Serial.println();
}

// ============================================================================
// INTERACTIVE SERIAL COMMAND PARSER
// ============================================================================

void processSerialInput() {
    while (Serial.available()) {
        char c = (char)Serial.read();
        if (c == '\r') continue;
        if (c == '\n') {
            serial_cmd_buffer[serial_cmd_idx] = '\0';
            if (serial_cmd_idx > 0) {
                handleCommand(serial_cmd_buffer);
            }
            serial_cmd_idx = 0;
        } else {
            if (serial_cmd_idx < sizeof(serial_cmd_buffer) - 1) {
                serial_cmd_buffer[serial_cmd_idx++] = c;
            }
        }
    }
}

void sendCommandAck(const char* cmd, const char* status, const char* msg) {
    JsonDocument ack;
    ack["schema_version"] = 1;
    ack["type"] = "command_ack";
    ack["source"] = "simulation";
    ack["timestamp_ms"] = millis();
    ack["command"] = cmd;
    ack["status"] = status;
    ack["message"] = msg;
    serializeJson(ack, Serial);
    Serial.println();
}

void handleCommand(const char* cmd) {
    char clean_cmd[64];
    strncpy(clean_cmd, cmd, sizeof(clean_cmd));
    clean_cmd[sizeof(clean_cmd) - 1] = '\0';

    // Trim trailing whitespace
    int len = strlen(clean_cmd);
    while (len > 0 && (clean_cmd[len - 1] == ' ' || clean_cmd[len - 1] == '\t')) {
        clean_cmd[--len] = '\0';
    }

    if (strcasecmp(clean_cmd, "HELP") == 0) {
        sendCommandAck(clean_cmd, "OK", "Supported commands: HELP, STATUS, FAULT <node>, RECOVER <node>, SCENARIO NORMAL, SCENARIO SURGE, RESET");
    } else if (strcasecmp(clean_cmd, "STATUS") == 0) {
        char status_msg[128];
        snprintf(status_msg, sizeof(status_msg), "Condition: %s, Gen: %.1fW, EffReq: %.1fW, Shed: %d, Faults: %d",
                 gridConditionToString(grid_condition), total_available_gen_w, total_effective_load_w, shed_loads_count, active_faults_count);
        sendCommandAck(clean_cmd, "OK", status_msg);
    } else if (strncasecmp(clean_cmd, "FAULT ", 6) == 0) {
        const char* target = clean_cmd + 6;
        bool found = false;
        for (int i = 0; i < TOTAL_NODES; i++) {
            if (strcasecmp(target, nodes[i].id) == 0) {
                nodes[i].manual_fault = true;
                found = true;
                break;
            }
        }
        if (found) {
            sendCommandAck(clean_cmd, "OK", "Node fault injected successfully");
        } else {
            sendCommandAck(clean_cmd, "ERROR", "Unknown node id. Use hospital, residential, commercial, industrial, or solar_farm");
        }
    } else if (strncasecmp(clean_cmd, "RECOVER ", 8) == 0) {
        const char* target = clean_cmd + 8;
        bool found = false;
        for (int i = 0; i < TOTAL_NODES; i++) {
            if (strcasecmp(target, nodes[i].id) == 0) {
                nodes[i].manual_fault = false;
                found = true;
                break;
            }
        }
        if (found) {
            sendCommandAck(clean_cmd, "OK", "Node fault cleared successfully");
        } else {
            sendCommandAck(clean_cmd, "ERROR", "Unknown node id");
        }
    } else if (strcasecmp(clean_cmd, "RESET") == 0) {
        for (int i = 0; i < TOTAL_NODES; i++) {
            nodes[i].manual_fault = false;
            nodes[i].load_state = LOAD_ON;
        }
        sendCommandAck(clean_cmd, "OK", "Simulator faults and states reset");
    } else if (strcasecmp(clean_cmd, "SCENARIO NORMAL") == 0) {
        for (int i = 0; i < TOTAL_NODES; i++) {
            nodes[i].manual_fault = false;
        }
        sendCommandAck(clean_cmd, "OK", "Scenario NORMAL active");
    } else if (strcasecmp(clean_cmd, "SCENARIO SURGE") == 0) {
        // Trigger simulated industrial surge
        sendCommandAck(clean_cmd, "OK", "Scenario SURGE active: adjust Industrial potentiometer to simulate high demand");
    } else {
        sendCommandAck(clean_cmd, "UNKNOWN_COMMAND", "Type HELP for list of valid commands");
    }
}

// ============================================================================
// HELPER CONVERSIONS
// ============================================================================

const char* gridConditionToString(GridCondition cond) {
    switch (cond) {
        case GRID_NORMAL:   return "NORMAL";
        case GRID_WARNING:  return "WARNING";
        case GRID_CRITICAL: return "CRITICAL";
        default:            return "UNKNOWN";
    }
}

const char* nodeStatusToString(NodeStatus st) {
    switch (st) {
        case STATUS_ONLINE:   return "ONLINE";
        case STATUS_WARNING:  return "WARNING";
        case STATUS_FAULT:    return "FAULT";
        case STATUS_ISOLATED: return "ISOLATED";
        default:              return "UNKNOWN";
    }
}
