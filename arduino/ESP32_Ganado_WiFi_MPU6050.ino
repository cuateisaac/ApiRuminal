#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

// Pines I2C. Ajustar segun la placa ESP32/ESP32-C3 usada.
#define SDA_PIN 8
#define SCL_PIN 9
#define LED_PIN 2

// Identificacion del dispositivo y del animal.
const char* DEVICE_ID = "BOLO-001";
const char* ANIMAL_ID = "VACA-001";
const char* SINIIGA = "SIN-ASIGNAR";
const char* FIRMWARE_VERSION = "ruminal-wifi-1.0.0";

// Red WiFi.
const char* WIFI_SSID = "TU_WIFI";
const char* WIFI_PASSWORD = "TU_PASSWORD";

// Endpoint de la API desplegada.
const char* API_URL = "https://TU-SERVICIO.onrender.com/livestock/telemetry";

// Si activas API_KEY en el servidor, coloca el mismo valor aqui.
const char* API_KEY = "";

Adafruit_MPU6050 mpu;

unsigned long lastSend = 0;
const unsigned long SEND_INTERVAL_MS = 3000;

float calculatePitch(float ax, float ay, float az) {
  return atan2(ax, sqrt(ay * ay + az * az)) * 180.0 / PI;
}

float calculateRoll(float ax, float ay, float az) {
  return atan2(ay, sqrt(ax * ax + az * az)) * 180.0 / PI;
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.print("Conectando WiFi");

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println();
  Serial.print("WiFi conectado. IP: ");
  Serial.println(WiFi.localIP());
}

bool initializeMpu() {
  Wire.begin(SDA_PIN, SCL_PIN);

  if (!mpu.begin()) {
    Serial.println("No se pudo iniciar MPU6050");
    return false;
  }

  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setGyroRange(MPU6050_RANGE_500_DEG);
  mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);

  Serial.println("MPU6050 listo");
  return true;
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  delay(1000);

  connectWifi();

  if (!initializeMpu()) {
    while (true) {
      digitalWrite(LED_PIN, HIGH);
      delay(100);
      digitalWrite(LED_PIN, LOW);
      delay(900);
    }
  }
}

void loop() {
  if (millis() - lastSend < SEND_INTERVAL_MS) {
    return;
  }

  lastSend = millis();

  sensors_event_t acceleration;
  sensors_event_t gyro;
  sensors_event_t temperature;

  mpu.getEvent(&acceleration, &gyro, &temperature);

  float ax = acceleration.acceleration.x;
  float ay = acceleration.acceleration.y;
  float az = acceleration.acceleration.z;
  float magnitud = sqrt(ax * ax + ay * ay + az * az);
  float pitch = calculatePitch(ax, ay, az);
  float roll = calculateRoll(ax, ay, az);
  float temp = temperature.temperature;

  if (isnan(magnitud) || isnan(pitch) || isnan(roll) || isnan(temp)) {
    Serial.println("Lectura invalida, no se envia telemetria");
    return;
  }

  Serial.println("========== TELEMETRIA GANADO ==========");
  Serial.print("Device: ");
  Serial.println(DEVICE_ID);
  Serial.print("AX: ");
  Serial.println(ax, 3);
  Serial.print("AY: ");
  Serial.println(ay, 3);
  Serial.print("AZ: ");
  Serial.println(az, 3);
  Serial.print("Magnitud: ");
  Serial.println(magnitud, 3);
  Serial.print("Pitch: ");
  Serial.println(pitch, 2);
  Serial.print("Roll: ");
  Serial.println(roll, 2);
  Serial.print("Temperatura: ");
  Serial.println(temp, 2);

  sendTelemetry(ax, ay, az, pitch, roll, magnitud, temp);
}

void sendTelemetry(float ax, float ay, float az, float pitch, float roll, float magnitud, float temperature) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi desconectado. Reintentando...");
    connectWifi();
  }

  HTTPClient http;
  http.begin(API_URL);
  http.addHeader("Content-Type", "application/json");

  if (strlen(API_KEY) > 0) {
    http.addHeader("x-api-key", API_KEY);
  }

  String json = "{";
  json += "\"deviceId\":\"" + String(DEVICE_ID) + "\",";
  json += "\"animalId\":\"" + String(ANIMAL_ID) + "\",";
  json += "\"siniiga\":\"" + String(SINIIGA) + "\",";
  json += "\"ax\":" + String(ax, 3) + ",";
  json += "\"ay\":" + String(ay, 3) + ",";
  json += "\"az\":" + String(az, 3) + ",";
  json += "\"pitch\":" + String(pitch, 2) + ",";
  json += "\"roll\":" + String(roll, 2) + ",";
  json += "\"magnitud\":" + String(magnitud, 3) + ",";
  json += "\"temperature\":" + String(temperature, 2) + ",";
  json += "\"battery\":null,";
  json += "\"rssi\":" + String(WiFi.RSSI()) + ",";
  json += "\"firmwareVersion\":\"" + String(FIRMWARE_VERSION) + "\",";
  json += "\"source\":\"esp32-wifi\"";
  json += "}";

  Serial.println("JSON enviado:");
  Serial.println(json);

  int httpCode = http.POST(json);
  String response = http.getString();

  Serial.print("HTTP Response: ");
  Serial.println(httpCode);
  Serial.println(response);

  if (httpCode == 201 || httpCode == 200) {
    digitalWrite(LED_PIN, HIGH);
    delay(150);
    digitalWrite(LED_PIN, LOW);
  }

  http.end();
}
