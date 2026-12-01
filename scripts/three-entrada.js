// Entrada del paquete three.js para la página del video (historias con personajes 3D y capa 3D) y para la caja de la simulación 3D
// (kit de animación: IK con CCDIKSolver, clonado/retarget con SkeletonUtils, contorno toon con OutlineEffect). Lo compila esbuild.config.mjs a media/video/vendor/pradera-three.js.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { OutlineEffect } from "three/examples/jsm/effects/OutlineEffect.js";
import { CCDIKSolver } from "three/examples/jsm/animation/CCDIKSolver.js";
window.PraderaThree = { THREE, GLTFLoader, SkeletonUtils, OutlineEffect, CCDIKSolver };
