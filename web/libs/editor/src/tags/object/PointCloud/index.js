import { inject } from "mobx-react";
import { destroy, getRoot, getType, types } from "mobx-state-tree";
import { Vector3 } from "three";
import ObjectBase from "../Base";
import Registry from "../../../core/Registry";
import { AnnotationMixin } from "../../../mixins/AnnotationMixin";
import { IsReadyWithDepsMixin } from "../../../mixins/IsReadyMixin";
import PointCloudView from "../../../components/PointCloudView/PointCloudView";
import { parseValue } from "../../../utils/data";
import ToolsManager from "../../../tools/Manager";
import { DrawingRegion } from "./DrawingRegion";
import { Polygon3DRegionModel } from "../../../regions/Polygon3DRegion";

const TagAttrs = types.model({
  value: types.maybeNull(types.string),
})

export const PointCloudEntity = types
  .model({
    id: types.identifier,
    src: types.string,
    index: types.number,
  })

const Model = types
  .model({
    type: "pointcloud",

    mode: types.optional(types.enumeration(["drawing", "viewing", "brush", "eraser"]), "viewing"),

    regions: types.array(
      types.union(Polygon3DRegionModel),
      [],
    ),

    drawingRegion: types.optional(DrawingRegion, null),
    currentPointCloudEntity: types.maybeNull(types.reference(PointCloudEntity)),
    pointCloudEntities: types.optional(types.array(PointCloudEntity), []),
  })
  .actions((self) => {
    const manager = ToolsManager.getInstance({ name: self.name });
    function afterAttach() {
      if (!self.store.task) return;

      const parsedValue = self.multiImage ? self.parsedValueList : self.parsedValue;
      const idPostfix = self.annotation ? `@${self.annotation.id}` : "";

      if (Array.isArray(parsedValue)) {
        parsedValue.forEach((src, index) => {
          self.pointCloudEntities.push({
            id: `${self.name}#${index}${idPostfix}`,
            src,
            index,
          });
        });
      } else {
        self.pointCloudEntities.push({
          id: `${self.name}#0${idPostfix}`,
          src: parsedValue,
          index: 0,
        });
      }

      self.currentPointCloudEntity = self.pointCloudEntities[0];
    }
    function getToolsManager() {
      return manager;
    }
    return {
      afterAttach,
      getToolsManager
    }
  })
  .views((self) => ({
    get store() {
      return getRoot(self);
    },
    get currentSrc() {
      return self.currentPointCloudEntity.src;
    },
    get parsedValue() {
      return parseValue(self.value, self.store.task.dataObj);
    },
    get canvasSize() {
      return {
        width: 100,
        height: 100
      }
    },
    createSerializedResult(region, value) {
      return {
        value
      }
    },
    isSamePixel({ x: x1, y: y1, z: z1 }, { x: x2, y: y2, z: z2 }) {
      if (!self.cameraRef) return false;

      const point1 = new Vector3(x1, y1, z1);
      const point2 = new Vector3(x2, y2, z2);

      const midPoint = new Vector3().addVectors(point1, point2).multiplyScalar(0.5);
      const cameraDistance = self.cameraRef.position.distanceTo(midPoint);

      const screenPoint1 = point1.clone().project(self.cameraRef);
      const screenPoint2 = point2.clone().project(self.cameraRef);

      const screenDistanceSquared = (
        (screenPoint1.x - screenPoint2.x) * (screenPoint1.x - screenPoint2.x) +
        (screenPoint1.y - screenPoint2.y) * (screenPoint1.y - screenPoint2.y)
      );

      const depthDiff = Math.abs(screenPoint1.z - screenPoint2.z);

      const baseScreenThreshold = 0.01;
      const baseDepthThreshold = 0.001;

      const distanceScale = Math.max(1, cameraDistance / 100);
      const screenThreshold = baseScreenThreshold * distanceScale;
      const depthThreshold = baseDepthThreshold * distanceScale;

      return (
        screenDistanceSquared <= screenThreshold * screenThreshold &&
        depthDiff <= depthThreshold
      );
    }
  }))
  .actions((self) => ({
    event(name, ev, screenX, screenY, screenZ) {
      self.getToolsManager().event(name, ev.evt || ev, screenX, screenY, screenZ);
    },
    states() {
      return self.annotation.toNames.get(self.name);
    },
    activeStates() {
      const states = self.states();

      return states && states.filter((s) => s.isSelected && s.type.includes("labels"));
    },
    checkLabels() {
      // there should be at least one available label or none of them should be selected
      const labelStates = self.activeStates() || [];
      const selectedStates = self.getAvailableStates();

      return selectedStates.length !== 0 || labelStates.length === 0;
    },
    setStageRef(ref) {
      self.stageRef = {
        container: () => ref
      };

      const currentTool = self.getToolsManager().findSelectedTool();

      currentTool?.updateCursor?.();
    },
    setCameraRef(ref) {
      self.cameraRef = ref;
    }
  }))

const PointCloudModel = types.compose(
  "PointCloudModel",
  TagAttrs,
  ObjectBase,
  AnnotationMixin,
  IsReadyWithDepsMixin,
  Model,
);

Registry.addTag("pointcloud", PointCloudModel, PointCloudView);
Registry.addObjectType(PointCloudModel);

const PointCloud = inject("store")(PointCloudView);

export { PointCloudModel, PointCloud };
