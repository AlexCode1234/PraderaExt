# Quaternius — personajes y animaciones (CC0 1.0)

Licencia: CC0 1.0 Universal (dominio público), ver `LICENSE-CC0.txt` (copiado del zip oficial). Autor: Quaternius (https://quaternius.com). Descargado el 2026-11-21 desde itch.io (versión Standard, gratuita).

| archivo | origen | qué trae |
|---|---|---|
| `hombre.glb` | Universal Base Characters [Standard] · `Base Characters/Godot - UE/Superhero_Male_FullBody.gltf` (https://quaternius.itch.io/universal-base-characters) | cuerpo, pelo, cejas y ojos; rig de 65 huesos (`root`, `pelvis`, `spine_01..03`, `upperarm_l`…) |
| `mujer.glb` | ídem · `Superhero_Female_FullBody.gltf` | ídem |
| `animaciones.glb` | Universal Animation Library [Standard] · `Unreal-Godot/UAL1_Standard.glb` (https://quaternius.itch.io/universal-animation-library) | 43 clips sin root motion: `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Idle_Talking_Loop`, `Interact`, `PickUp_Table`, `Push_Loop`, `Dance_Loop`, `Jump_*`, `Sitting_*`… |
| `animaciones2.glb` | Universal Animation Library 2 [Standard] · `Unreal-Godot/UAL2_Standard.glb` (https://quaternius.itch.io/universal-animation-library-2) | 43 clips más: `Yes`, `Idle_No_Loop`, `Idle_FoldArms_Loop`, `Idle_TalkingPhone_Loop`, `Walk_Carry_Loop`, `OverhandThrow`, `Chest_Open`… |

Los personajes y las dos bibliotecas comparten el mismo esqueleto (mismos nombres de hueso): los clips se aplican sin retarget.

Cambio sobre el original: los `.gltf` se empaquetaron a `.glb` con `scripts/empaquetar-modelos-kit.mjs`, conservando solo las texturas de color base (se quitaron normal y rugosidad: el kit los pinta en toon). Mallas, esqueleto y clips no se tocaron.
