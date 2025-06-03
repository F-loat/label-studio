import { memo, useContext, useEffect, useMemo } from "react";
import { destroy, detach, getRoot, isAlive, types } from "mobx-state-tree";

import Constants from "../core/Constants";
import NormalizationMixin from "../mixins/Normalization";
import RegionsMixin from "../mixins/Regions";
import Registry from "../core/Registry";
import { PointCloudModel } from "../tags/object/PointCloud";
import { Polygon3DPoint, Polygon3DPointView } from "./Polygon3DPoint";
import { guidGenerator } from "../core/Helpers";
import { AreaMixin } from "../mixins/AreaMixin";
import { useRegionStyles } from "../hooks/useRegionColor";
import { AliveRegion } from "./AliveRegion";
import { observer } from "mobx-react";
import { PointCloudViewContext } from "../components/PointCloudView/PointCloudViewContext";
import { FF_DEV_3793, isFF } from "../utils/feature-flags";
import { fixMobxObserve } from "../utils/utilities";
import { Points, Line } from "@react-three/drei";

const Model = types
  .model({
    id: types.optional(types.identifier, guidGenerator),
    pid: types.optional(types.string, guidGenerator),
    type: "polygon3dregion",
    object: types.late(() => types.reference(PointCloudModel)),

    points: types.array(types.union(Polygon3DPoint, types.array(types.number)), []),
    closed: true,
  })
  .volatile(() => ({
    mouseOverStartPoint: false,
    selectedPoint: null,
    hideable: true,
    _supportsTransform: true,
    useTransformer: true,
    preferTransformer: false,
    supportsRotate: false,
    supportsScale: true,
  }))
  .views((self) => ({
    get store() {
      return getRoot(self);
    },
    get bboxCoords() {
      if (!self.points?.length || !isAlive(self)) return {};

      const bbox = self.points.reduce(
        (bboxCoords, point) => ({
          left: Math.min(bboxCoords.left, point.x),
          top: Math.min(bboxCoords.top, point.y),
          right: Math.max(bboxCoords.right, point.x),
          bottom: Math.max(bboxCoords.bottom, point.y),
        }),
        {
          left: self.points[0].x,
          top: self.points[0].y,
          right: self.points[0].x,
          bottom: self.points[0].y,
        },
      );

      return bbox;
    },
    get flattenedPoints() {
      return getFlattenedPoints(this.points);
    },
    get control() {
      // that's a little bit tricky, but it seems that having a tools field is necessary for the region-creating control tag and it's might be a clue
      return self.results.find((result) => result.from_name.tools)?.from_name;
    },
  }))
  .actions((self) => {
    return {
      afterCreate() {
        if (!self.points.length) return;
        if (!self.points[0].id) {
          self.points = self.points.map(([x, y, z], index) => ({
            id: guidGenerator(),
            x,
            y,
            z,
            size: self.pointSize,
            style: self.pointStyle,
            index,
          }));
        }
      },

      /**
       * @todo excess method; better to handle click only on start point
       * Handler for mouse on start point of Polygon3D
       * @param {boolean} val
       */
      setMouseOverStartPoint(value) {
        self.mouseOverStartPoint = value;
      },

      // @todo not used
      setSelectedPoint(point) {
        if (self.selectedPoint) {
          self.selectedPoint.selected = false;
        }

        point.selected = true;
        self.selectedPoint = point;
      },

      handleMouseMove({ e, flattenedPoints }) {
        const { offsetX, offsetY } = e.evt;
        const [cursorX, cursorY] = self.parent.fixZoomedCoords([offsetX, offsetY]);
        const [x, y] = getAnchorPoint({ flattenedPoints, cursorX, cursorY });

        const group = e.currentTarget;
        const layer = e.currentTarget.getLayer();
        const zoom = self.parent.zoomScale;

        moveHoverAnchor({ point: [x, y], group, layer, zoom });
      },

      handleMouseLeave({ e }) {
        removeHoverAnchor({ layer: e.currentTarget.getLayer() });
      },

      handleLineClick({ e, flattenedPoints, insertIdx }) {
        if (!self.closed || !self.selected) return;

        e.cancelBubble = true;

        removeHoverAnchor({ layer: e.currentTarget.getLayer() });

        const { offsetX, offsetY } = e.evt;

        const [cursorX, cursorY] = self.parent.fixZoomedCoords([offsetX, offsetY]);
        const point = getAnchorPoint({ flattenedPoints, cursorX, cursorY });

        self.insertPoint(insertIdx, point[0], point[1]);
      },

      deletePoint(point) {
        const willNotEliminateClosedShape = self.points.length <= 3 && point.parent.closed;
        const isLastPoint = self.points.length === 1;
        const isSelected = self.selectedPoint === point;

        if (willNotEliminateClosedShape || isLastPoint) return;
        if (isSelected) self.selectedPoint = null;
        destroy(point);
      },

      addPoint(x, y, z) {
        if (self.closed) return;

        const point = self.control?.getSnappedPoint({ x, y, z });

        self._addPoint(x, y, z);
        // self._addPoint(point.x, point.y);
      },

      setPoints(points) {
        self.points.forEach((p, idx) => {
          p.x = points[idx * 3];
          p.y = points[idx * 3 + 1];
          p.z = points[idx * 3 + 2];
        });
      },

      insertPoint(insertIdx, x, y, z) {
        const pointCoords = self.control?.getSnappedPoint({
          x: self.parent.canvasToInternalX(x),
          y: self.parent.canvasToInternalY(y),
          z: self.parent.canvasToInternalZ(z),
        });
        const isMatchWithPrevPoint =
          self.points[insertIdx - 1] && self.parent.isSamePixel(pointCoords, self.points[insertIdx - 1]);
        const isMatchWithNextPoint =
          self.points[insertIdx] && self.parent.isSamePixel(pointCoords, self.points[insertIdx]);

        if (isMatchWithPrevPoint || isMatchWithNextPoint) {
          return;
        }

        const p = {
          id: guidGenerator(),
          x: pointCoords.x,
          y: pointCoords.y,
          z: pointCoords.z,
          size: self.pointSize,
          style: self.pointStyle,
          index: self.points.length,
        };

        self.points.splice(insertIdx, 0, p);

        return self.points[insertIdx];
      },

      _addPoint(x, y, z) {
        const firstPoint = self.points[0];

        if (self.points.length > 5) {
          self.closePoly();
          return;
        }

        // This is mostly for "snap to pixel" mode,
        // 'cause there is also an ability to close polygon3d by clicking on the first point precisely
        if (self.parent.isSamePixel(firstPoint, { x, y, z })) {
          self.closePoly();
          return;
        }

        self.points.push({
          id: guidGenerator(),
          x,
          y,
          z,
          size: self.pointSize,
          style: self.pointStyle,
          index: self.points.length,
        });
      },

      closePoly() {
        if (self.closed || self.points.length < 3) return;
        self.closed = true;
      },

      canClose(x, y, z) {
        if (self.points.length < 2) return false;

        const p1 = self.points[0];
        const p2 = { x, y, z };

        const r = 50;
        const dist_points = (p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2;

        if (dist_points < r) {
          return true;
        }
        return false;
      },

      destroyRegion() {
        detach(self.points);
        destroy(self.points);
      },

      afterUnselectRegion() {
        if (self.selectedPoint) {
          self.selectedPoint.selected = false;
        }

        // self.points.forEach(p => p.computeOffset());
      },

      setScale(x, y, z) {
        self.scaleX = x;
        self.scaleY = y;
        self.scaleZ = z;
      },

      updateImageSize() {},

      /**
       * @example
       * {
       *   "original_width": 1920,
       *   "original_height": 1280,
       *   "image_rotation": 0,
       *   "value": {
       *     "points": [[2, 2, 2], [3.5, 8.1, 2.1], [3.5, 12.6, 1.6]],
       *     "polygon3dlabels": ["Car"]
       *   }
       * }
       * @typedef {Object} Polygon3DRegionResult
       * @property {number} original_width width of the original image (px)
       * @property {number} original_height height of the original image (px)
       * @property {number} image_rotation rotation degree of the image (deg)
       * @property {Object} value
       * @property {number[][]} value.points list of (x, y, z) coordinates of the polygon3d by percentage of the image size (0-100)
       */

      /**
       * @return {Polygon3DRegionResult}
       */
      serialize() {
        const value = {
          points: self.points.map((p) => [p.x, p.y, p.z]),
          closed: self.closed,
        };

        return self.parent.createSerializedResult(self, value);
      },
    };
  });

const Polygon3DRegionModel = types.compose(
  "Polygon3DRegionModel",
  RegionsMixin,
  AreaMixin,
  NormalizationMixin,
  Model,
);

/**
 * Get coordinates of anchor point
 * @param {array} flattenedPoints
 * @param {number} cursorX coordinates of cursor X
 * @param {number} cursorY coordinates of cursor Y
 */
function getAnchorPoint({ flattenedPoints, cursorX, cursorY }) {
  const [point1X, point1Y, point2X, point2Y] = flattenedPoints;
  const y =
    ((point2X - point1X) * (point2X * point1Y - point1X * point2Y) +
      (point2X - point1X) * (point2Y - point1Y) * cursorX +
      (point2Y - point1Y) * (point2Y - point1Y) * cursorY) /
    ((point2Y - point1Y) * (point2Y - point1Y) + (point2X - point1X) * (point2X - point1X));
  const x =
    cursorX -
    ((point2Y - point1Y) *
      (point2X * point1Y - point1X * point2Y + cursorX * (point2Y - point1Y) - cursorY * (point2X - point1X))) /
      ((point2Y - point1Y) * (point2Y - point1Y) + (point2X - point1X) * (point2X - point1X));

  return [x, y];
}

function getFlattenedPoints(points) {
  const p = points.map((p) => [p.canvasX, p.canvasY, p.canvasZ]);

  return p.reduce((flattenedPoints, point) => flattenedPoints.concat(point), []);
}

function getHoverAnchor({ layer }) {
  return layer.findOne(".hoverAnchor");
}

/**
 * Create new anchor for current polygon3d
 */
function createHoverAnchor({ point, group, layer, zoom }) {
  return null;
}

function moveHoverAnchor({ point, group, layer, zoom }) {
  const hoverAnchor = getHoverAnchor({ layer }) || createHoverAnchor({ point, group, layer, zoom });

  hoverAnchor.to({ x: point[0], y: point[1], z: point[2], duration: 0 });
}

function removeHoverAnchor({ layer }) {
  const hoverAnchor = getHoverAnchor({ layer });

  if (!hoverAnchor) return;
  hoverAnchor.destroy();
  layer.draw();
}

const HtxPolygon3DView = ({ item, setShapeRef }) => {
  const { store } = item;
  const { suggestion } = useContext(PointCloudViewContext) ?? {};

  const regionStyles = useRegionStyles(item, {
    useStrokeAsFill: true,
  });

  useEffect(() => {
    if (!item.closed) item.control.tools.Polygon3D.resumeUnfinishedRegion(item);
  }, [item.closed]);

  if (!item.parent) return null;

  const points = item.points.map(p => [p.x, p.y, p.z])

  function renderCircle({ points, idx }) {
    const name = `anchor_${points.length}_${idx}`;
    const point = points[idx];

    if (!item.closed || (item.closed && item.selected)) {
      return <Polygon3DPointView item={point} name={name} key={name} />;
    }
  }

  function renderCircles(points) {
    if (item.closed && (item.parent.useTransformer || !item.selected)) {
      return null;
    }
    return (
      <Points>
        <pointsMaterial vertexColors size={0.4} />
        {points.map((p, idx) => renderCircle({ points, idx }))}
      </Points>
    )
  }

  return (
    <>
      <Line
        points={item.closed ? points.concat(points[0]) : points}
        color={regionStyles.strokeColor}
        lineWidth={2}
      />

      {item.points && !item.isReadOnly() ? renderCircles(item.points) : null}
    </>
  )
};

const HtxPolygon3D = AliveRegion(HtxPolygon3DView, {
  shouldNotUsePortal: true,
});

Registry.addTag("polygon3dregion", Polygon3DRegionModel, HtxPolygon3D);
Registry.addRegionType(Polygon3DRegionModel, "pointcloud", (value) => !!value.points);

export { Polygon3DRegionModel, HtxPolygon3D };
