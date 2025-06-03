import { inject } from "mobx-react";
import { destroy, getRoot, getType, types } from "mobx-state-tree";
import ObjectBase from "../Base";
import Registry from "../../../core/Registry";
import { AnnotationMixin } from "../../../mixins/AnnotationMixin";
import { IsReadyWithDepsMixin } from "../../../mixins/IsReadyMixin";
import PointCloudView from "../../../components/PointCloudView/PointCloudView";
import { parseValue } from "../../../utils/data";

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

    currentPointCloudEntity: types.maybeNull(types.reference(PointCloudEntity)),
    pointCloudEntities: types.optional(types.array(PointCloudEntity), []),
  })
  .actions((self) => {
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
    return {
      afterAttach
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
