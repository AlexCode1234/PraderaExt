# Recortes con ComfyUI

La tarjeta **Quitar fondo con ComfyUI** y la plantilla **Quitar el fondo de una imagen** separan el sujeto de una imagen PNG, JPEG o WebP. El resultado es un PNG con alfa que puede entrar a otra tarjeta mediante `{{steps.recorte.archivo}}`.

Usa el servidor local en `127.0.0.1:8188` con `birefnet.safetensors` en `models/background_removal`. En el equipo del autor el arranque manual está en `~/ia-local/herramientas/comfyui/iniciar-comfyui.ps1`. La tarjeta comparte la cola de imágenes locales de la extensión y ejecuta un grafo fijo de nodos de ComfyUI. [API local de ComfyUI](https://docs.comfy.org/development/comfyui-server/comms_routes)

El recorte sirve para superponer un producto, una foto o un elemento gráfico sobre otra composición. Las pruebas anteriores de BiRefNet aportan un caso conocido para esta integración. Wan, LTX y la sincronía labial dependen de grafos, pesos y requisitos de memoria distintos. Su evaluación de calidad y consumo queda separada del recorte.
