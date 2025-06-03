import { Points } from 'three';
import { observer } from "mobx-react"
import { Canvas } from '@react-three/fiber';
import { useEffect, useRef } from "react";
import { CameraControls, Grid } from '@react-three/drei';
import { createPoints } from './pcdLoader';

function PointCloudGround() {
  const gridConfig = {
    cellSize: 0.5,
    cellThickness: 0.5,
    cellColor: '#888',
    sectionSize: 3,
    sectionThickness: 1,
    sectionColor: '#666',
    fadeDistance: 30,
    fadeStrength: 1,
    followCamera: false,
    infiniteGrid: true
  }
  return <Grid
    position={[0, 0, -1.5]}
    rotation={[Math.PI/2, 0, 0]}
    args={[10.5, 10.5]}
    {...gridConfig}
  />
}

function PointCloudCameraControl () {
  return (
    <CameraControls
      makeDefault
      infinityDolly
      smoothTime={0}
      azimuthRotateSpeed={0.8}
      polarRotateSpeed={0.8}
      dollySpeed={0.5}
      draggingSmoothTime={0}
    />
  )
}

const PointCloudRenderer = ({ url }: { url: string }) => {
  const pointsRef = useRef<Points | null>(null);

  useEffect(() => {
    if (!url) return
    createPoints(url).then(points => {
      if (!pointsRef.current) return;
      pointsRef.current.geometry = points.geometry;
      pointsRef.current.material = points.material;
    });
  }, [url]);

  return (
    <points ref={pointsRef}>
      <bufferGeometry />
      <pointsMaterial size={0.01} vertexColors />
    </points>
  );
};


const PointCloudView = observer((props) => {
  const { currentSrc } = props.item;

  console.log("PointCloudView", props);

  return (
    <div className='aspect-video max-h-full'>
      <Canvas dpr={window.devicePixelRatio} camera={{ position: [5, -8, 3], up: [0, 0, 1] }}>
        <ambientLight intensity={0.3} />
        <color attach="background" args={[0x111111]} />
        <PointCloudRenderer url={currentSrc} />
        <PointCloudCameraControl />
        <PointCloudGround />
      </Canvas>
    </div>
  )
})

export default PointCloudView
