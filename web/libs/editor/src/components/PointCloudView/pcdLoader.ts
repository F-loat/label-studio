import { PCDLoader } from 'three/examples/jsm/loaders/PCDLoader.js';
import * as THREE from 'three';

const loader = new PCDLoader();

export const createPoints = (url: string) => {
  return new Promise<THREE.Points>((resolve, reject) => {
    loader.load(
      url,
      ( points ) => resolve(points),
      p => {

      },
      e => reject(e)
    )
  })
};
