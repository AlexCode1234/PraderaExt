---
name: Personaje persistente y hoja de modelo
description: Crear un personaje original y mantener su rostro, silueta, vestuario, voz y escala entre planos de un videoclip, libro o videojuego
triggers: personaje persistente, personajes persistentes, mismo personaje, consistencia de personajes, hoja de personaje, hoja de modelo, turnaround, soul id, cuerpo de frente, diseno de personajes, personaje original, continuidad de personaje
---
**Hoja de modelo**. Dibuja o genera una vista maestra en pose neutra. Define tres rasgos que un dibujante pueda comprobar, por ejemplo nariz recta corta, abrigo que llega a la rodilla y bolso de cobre sobre la cadera izquierda. Registra proporciones y colores. Asigna una versión a la ficha y el mismo identificador al personaje en cada plano.

| Lámina | Encuadre | Qué tiene que resolver |
| --- | --- | --- |
| Rostro | Frontal neutro, tres cuartos y perfil; ojos a la misma altura | Forma de la nariz, mandíbula y nacimiento del cabello |
| Cuerpo | Frente, perfil y espalda, de cabeza a pies, misma escala y luz suave | Altura relativa, silueta y largo del vestuario |
| Detalle posterior | Recorte de nuca a cintura, con el pelo apartado si tapa la prenda | Cierres, costuras y dónde se sujeta el accesorio; conservar también la vista de espalda completa |
| Actuación | Una tira de tres poses: anticipación, contacto y asentamiento | Cómo se mueve el personaje; qué termina de moverse un instante después |
| Escenario | Plano general con el objeto de escala, dirección de la luz y una referencia de color | Dónde está el personaje y en qué dirección puede desplazarse |

Exporta cada vista por separado además de la hoja conjunta. En Higgsfield reutiliza el **Character Element** del personaje y, cuando esté disponible, un **Location Element** del escenario. Para planos con dos personas, conserva una referencia y una posición inequívocas por persona. Elige las entradas que admite el modelo concreto. Si solo acepta un fotograma inicial, compón la imagen del plano con esas referencias y anima esa imagen. Para identidad facial fotográfica con permiso, usa **Soul ID** y su guía de fotos. Las vistas de vestuario sirven como material de arte; un recorte sin cara no entrena la identidad facial.

**Prueba de continuidad**. Compara frontal, primer plano en tres cuartos y salida de espaldas. ¿El bolso cambió de lado? ¿El contraluz nace de la lámpara que estaba en el plano general? ¿La mano que abre la puerta sigue siendo la misma después del corte? Corrige el plano que falla desde la vista maestra y conserva las tomas aprobadas.

**Prompt para un plano original.** «Iria, cartógrafa, abrigo gris hasta la rodilla y bolso de cobre a la izquierda. Perfil izquierdo en un embarcadero de madera al amanecer. Acerca la mano al mapa, duda, luego toca el centro. Cámara fija hasta el contacto; leve acercamiento al descubrir la luz bajo el papel. El extremo de la bufanda se posa al final». Para el contraplano, cambia distancia y acción, conserva el mismo personaje, lugar y lado de la luz.

Recetas originales del proveedor: https://github.com/higgsfield-ai/skills/tree/main/higgsfield-generate y https://github.com/higgsfield-ai/skills/tree/main/higgsfield-soul-id . Guía de Elements: https://higgsfield.ai/blog/consistent-characters-locations .
