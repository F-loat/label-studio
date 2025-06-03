import { useState } from "react";
import { observer } from "mobx-react";
import { getParent, hasParent, types } from "mobx-state-tree";

import { guidGenerator } from "../core/Helpers";
import { useRegionStyles } from "../hooks/useRegionColor";
import { AnnotationMixin } from "../mixins/AnnotationMixin";
import { FF_DEV_3793, isFF } from "../utils/feature-flags";
import { Point } from "@react-three/drei";

const Polygon3DPointModel = types
  .model("Polygon3DPoint", {
    id: types.optional(types.identifier, guidGenerator),

    x: types.number,
    y: types.number,
    z: types.number,

    index: types.number,

    style: "circle",
    size: "small",
  })
  .volatile(() => ({
    selected: false,
  }))
  .views((self) => ({
    get parent() {
      if (!hasParent(self, 2)) return null;
      return getParent(self, 2);
    },

    get stage() {
      return self.parent?.parent;
    },
  }))
  .actions((self) => ({
    /**
     * External function for Polygon3D Parent
     * @param {number} x
     * @param {number} y
     * @param {number} z
     */

    movePoint(offsetX, offsetY, offsetZ) {
      const dx = self.stage.canvasToInternalX(offsetX);
      const dy = self.stage.canvasToInternalY(offsetY);
      const dz = self.stage.canvasToInternalZ(offsetZ);

      self.x = self.x + dx;
      self.y = self.y + dy;
      self.z = self.z + dz;
    },

    _setPos(x, y, z) {
      self.x = x;
      self.y = y;
      self.z = z;
    },
    _movePoint(canvasX, canvasY) {
      const point = self.parent.control?.getSnappedPoint({
        x: self.stage.canvasToInternalX(canvasX),
        y: self.stage.canvasToInternalY(canvasY),
        z: self.stage.canvasToInternalZ(canvasZ),
      });

      self._setPos(point.x, point.y, point.z);
    },

    /**
     * Close polygon3d
     * @param {*} ev
     */
    closeStartPoint() {
      if (self.annotation.isReadOnly()) return;
      if (self.parent.closed) return;

      if (self.parent.mouseOverStartPoint) {
        self.parent.closePoly();
      }
    },

    handleMouseOverStartPoint(ev) {
      ev.cancelBubble = true;

      const stage = self.stage?.stageRef;

      if (!stage) return;
      stage.container().style.cursor = "crosshair";

      /**
       * Check if polygon3d > 2 points and closed point
       */
      if (self.parent.closed || self.parent.points.length < 3) return;

      const startPoint = ev.target;

      if (self.style === "rectangle") {
        startPoint.setX(startPoint.x() - startPoint.width() / 2);
        startPoint.setY(startPoint.y() - startPoint.height() / 2);
      }

      const scaleMap = {
        small: 2,
        medium: 3,
        large: 4,
      };

      const scale = scaleMap[self.size];

      startPoint.scale({
        x: scale / self.stage.zoomScale,
        y: scale / self.stage.zoomScale,
        z: scale / self.stage.zoomScale,
      });

      self.parent.setMouseOverStartPoint(true);
    },

    handleMouseOutStartPoint(ev) {
      const t = ev.target;

      const stage = self.stage?.stageRef;

      if (!stage) return;
      stage.container().style.cursor = "default";

      if (self.style === "rectangle") {
        t.setX(t.x() + t.width() / 2);
        t.setY(t.y() + t.height() / 2);
      }

      t.scale({
        x: 1 / self.stage.zoomScale,
        y: 1 / self.stage.zoomScale,
        z: 1 / self.stage.zoomScale,
      });

      self.parent.setMouseOverStartPoint(false);
    },

    getSkipInteractions() {
      return self.parent.control.obj.getSkipInteractions();
    },
  }));

const Polygon3DPoint = types.compose("Polygon3DPoint", AnnotationMixin, Polygon3DPointModel);

const Polygon3DPointView = observer(({ item, name }) => {
  if (!item.parent) return;

  const fill = item.selected ? "green" : "white";

  return <Point position={[item.x, item.y, item.z]} color={fill} />;
});

export { Polygon3DPoint, Polygon3DPointView };
