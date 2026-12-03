---
name: cloudwatch-incidentes
description: "Correlaciona métricas y CloudWatch Logs Insights para documentar un incidente AWS."
metadata:
  triggers: "cloudwatch, logs insights, alarmas aws, metricas aws"
---

Fija UTC, cuenta, región, rango y grupos de logs. Consulta primero alarmas y métricas con sus dimensiones exactas. En Logs Insights inicia una búsqueda acotada y espera su estado terminal antes de interpretar resultados. Conserva el id de consulta y evidencia mínima. Evita exportar cuerpos o identificadores de clientes si basta con agregados.

[Documentación de referencia](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AnalyzingLogData.html)
