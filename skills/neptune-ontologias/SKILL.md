---
name: neptune-ontologias
description: "Diseña o consulta grafos en Neptune y valida modelos ontológicos RDF."
metadata:
  triggers: "neptune, ontologia, grafo rdf, sparql, owl, shacl, gremlin, opencypher"
---

Confirma si el modelo es grafo de propiedades o RDF. Para propiedades verifica openCypher/Gremlin según el cliente; para RDF usa SPARQL en el endpoint correspondiente de Neptune Database. Da a entidades IRIs estables y separa vocabulario, instancias y procedencia. Versiona ontología y formas, valida SHACL en el entorno habilitado, y no atribuyas automáticamente ese soporte al endpoint de consulta.

[Documentación de referencia](https://docs.aws.amazon.com/neptune/latest/userguide/feature-sparql-compliance.html)
[Documentación de referencia](https://www.w3.org/TR/shacl/)
