---
name: dynamodb-operaciones
description: "Consulta datos y diagnostica acceso en DynamoDB usando claves e índices declarados."
metadata:
  triggers: "dynamodb, dynamo db, amazon dynamo, gsi, clave de particion"
---

Lee primero DescribeTable para obtener esquema, claves e índices. Usa GetItem para una clave completa y Query para una partición, paginando mediante LastEvaluatedKey y acotando la proyección. Usa Scan solo cuando la pregunta realmente requiera recorrer datos y documenta coste. Para escrituras aprobadas considera condiciones o transacciones según la invariancia requerida.

[Documentación de referencia](https://awslabs.github.io/mcp/servers/dynamodb-mcp-server)
