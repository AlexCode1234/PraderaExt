---
name: Automatización con n8n y MCP
description: Conectar desde Pradera un workflow concreto mediante el nodo MCP Server Trigger de n8n.
triggers: n8n, automatizacion, mcp, workflow
---
En n8n expón un workflow de prueba como herramienta con MCP Server Trigger. Define entradas y salida explícitas. En Pradera configura la URL y autorización del flujo en Tools y MCP. Para autenticación con Bearer, define N8N_MCP_TOKEN en el entorno que inicia Pradera; la configuración solo referencia esa variable. Primero usa una tarjeta MCP para leer datos ficticios y una tarjeta IDE para ver el resultado. Para escrituras configura la tarjeta como escritura y prueba la ruta de revisión con una cuenta de prueba.
[MCP Server Trigger de n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-langchain.mcptrigger/)
