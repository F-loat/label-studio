import { Points, Raycaster, Vector2, Plane, Vector3 } from 'three';
import { observer, useObserver } from "mobx-react"
import { Canvas, useThree } from '@react-three/fiber';
import { Fragment, memo, useEffect, useRef } from "react";
import { CameraControls, Grid } from '@react-three/drei';
import { createPoints } from './pcdLoader';
import { ObjectTag } from '../Tags/Object';
import { IAnyStateTreeNode, isAlive } from 'mobx-state-tree';
import Tree from '../../core/Tree';
import { chunks } from '../../utils/utilities';
import { PointCloudViewProvider } from './PointCloudViewContext';

function PointCloudGround({ groundRef }) {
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
    ref={groundRef}
    position={[0, 0, -0.5]}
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

const Region = memo(({ region, showSelected = false }: {
  region: IAnyStateTreeNode,
  showSelected?: boolean
}) => {
  return useObserver(() => Tree.renderItem(region, region.annotation, true));
});

const RegionsLayer = memo(({ regions, showSelected = false }: {
  regions: IAnyStateTreeNode[],
  showSelected?: boolean
}) => {
  return regions.map((el) => <Region key={`region-${el.id}`} region={el} showSelected={showSelected} />);
});

const Regions = memo(({ regions, chunkSize = 15, suggestion = false, showSelected = false }: {
  regions: IAnyStateTreeNode[],
  chunkSize?: number,
  suggestion?: boolean,
  showSelected?: boolean
}) => {
  return (
    <PointCloudViewProvider value={{ suggestion }}>
      {(chunkSize ? chunks(regions, chunkSize) : regions).map((chunk, i) => (
        <RegionsLayer
          key={`chunk-${i}`}
          regions={chunk}
          showSelected={showSelected}
        />
      ))}
    </PointCloudViewProvider>
  );
});

const StageContent = observer(({ item, store }) => {
  if (!isAlive(item)) return null;

  const { regs: regions, suggestions } = item

  return (
    <>
      {!!regions?.length && <Regions
        key={'shape'}
        regions={regions}
        suggestion={false}
      />}
      {!!suggestions?.length && <Regions
        key={'suggestedShape'}
        regions={suggestions}
        suggestion={true}
      />}
    </>
  )
})

const SceneController = (props) => {
  const { item } = props
  const { camera } = useThree();

  useEffect(() => {
    item.setCameraRef(camera)
  }, [camera])

  return null
}

const PointCloudView = observer((props) => {
  const { item } = props
  const { currentSrc } = item;
  const groundRef = useRef(null);

  const { current: self } = useRef<{
    skipNextMouseDown: boolean
    mouseDownPoint: { x: number, y: number, z: number } | null
    mouseUpPoint: { x: number, y: number, z: number } | null
    skipNextMouseUp: boolean
    skipNextClick: boolean
  }>({
    skipNextMouseDown: false,
    mouseDownPoint: null,
    mouseUpPoint: null,
    skipNextMouseUp: false,
    skipNextClick: false
  })

  const handleMouseDown = (e) => {
    self.skipNextMouseDown = self.skipNextMouseUp = self.skipNextClick = false;
    const domElement = item.stageRef.container()

    if (groundRef.current && domElement) {
      // 创建射线检测器
      const raycaster = new Raycaster();
      const mouse = new Vector2();
      const canvas = domElement;
      const rect = canvas.getBoundingClientRect();

      // 计算鼠标在标准化设备坐标中的位置
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      // 从相机位置发射射线
      raycaster.setFromCamera(mouse, item.cameraRef);

      // 创建地平面
      const groundPlane = new Plane(new Vector3(0, 0, 1), 0.5); // z = -0.5 是地面的位置
      const intersectionPoint = new Vector3();

      // 计算射线与地面的交点
      if (raycaster.ray.intersectPlane(groundPlane, intersectionPoint)) {
        self.mouseDownPoint = {
          x: intersectionPoint.x,
          y: intersectionPoint.y,
          z: intersectionPoint.z
        };

        // 传递实际的交点坐标给事件
        item.event("mousedown", e, intersectionPoint.x, intersectionPoint.y, intersectionPoint.z);
      }
    }
  }

  const handleMouseUp = (e) => {
    const domElement = item.stageRef.container()
    if (groundRef.current && domElement) {
      // 创建射线检测器
      const raycaster = new Raycaster();
      const mouse = new Vector2();
      const canvas = domElement;
      const rect = canvas.getBoundingClientRect();

      // 计算鼠标在标准化设备坐标中的位置
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      // 从相机位置发射射线
      raycaster.setFromCamera(mouse, item.cameraRef);

      // 创建地平面
      const groundPlane = new Plane(new Vector3(0, 0, 1), 0.5); // z = -0.5 是地面的位置
      const intersectionPoint = new Vector3();

      // 计算射线与地面的交点
      if (raycaster.ray.intersectPlane(groundPlane, intersectionPoint)) {
        self.mouseDownPoint = {
          x: intersectionPoint.x,
          y: intersectionPoint.y,
          z: intersectionPoint.z
        };

        // 传递实际的交点坐标给事件
        item.event("mouseup", e, intersectionPoint.x, intersectionPoint.y, intersectionPoint.z);
        item.event("click", e, intersectionPoint.x, intersectionPoint.y, intersectionPoint.z);
      }
    }
  }

  return (
    <ObjectTag item={item} className="aspect-video max-h-full">
      <Canvas
        ref={(ref) => {
          item.setStageRef(ref);
        }}
        dpr={window.devicePixelRatio}
        camera={{ position: [5, -8, 3], up: [0, 0, 1] }}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
      >
        <ambientLight intensity={0.3} />
        <color attach="background" args={[0x111111]} />
        <PointCloudRenderer url={currentSrc} />
        <PointCloudCameraControl />
        <PointCloudGround groundRef={groundRef} />
        <StageContent item={item} store={item.store} />
        <SceneController item={item} />
      </Canvas>
    </ObjectTag>
  )
})

export default PointCloudView
