---
name: scudo-defensivo
description: "Revisa seguridad defensiva de aplicaciones, configuración, inventario y remediaciones."
metadata:
  triggers: "scudo, hardening, auditoria defensiva, revision de seguridad, amenazas, remediacion"
---

Acota activos propios, entorno e identidades. Revisa código, configuración, dependencias, gestión de secretos y controles de acceso con validaciones defensivas. Documenta evidencia mínima, severidad, mitigación, responsable y verificación posterior. Para hallazgos activos prioriza preservar evidencia, contener y coordinar. No diseñes exploits, intrusión, evasión ni ejecución ofensiva autónoma.

[Documentación de referencia](https://owasp.org/www-project-application-security-verification-standard/)


Para un diff, identifica primero si toca interfaz, gateway o backend. De Mega Escudo reutiliza la separación por capa, la revisión de secretos, la verificación de dependencias y el reporte con evidencia y remediación. Consulta resultados existentes de Semgrep o SonarQube cuando estén autorizados; usa Git para ubicar el cambio y Playwright de Pradera para revisión funcional o lectura de superficies propias. Un aviso aislado requiere corroboración en el contexto. Conserva las reglas internas del proyecto en su propio espacio y usa referencias públicas en skills compartidas.
