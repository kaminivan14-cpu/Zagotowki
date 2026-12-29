import { tr } from "../i18n/runtime.js";
// РБ-057: the 12 palette tokens of a department (same list as app_private.department_palette()).
export const DEPARTMENT_COLORS = ["slate", "red", "orange", "amber", "lime", "green", "teal", "cyan", "blue", "indigo", "violet", "pink"];
export const colorName = (c) =>
  ({
    slate: tr("Сірий"),
    red: tr("Червоний"),
    orange: tr("Помаранчевий"),
    amber: tr("Бурштиновий"),
    lime: tr("Салатовий"),
    green: tr("Зелений"),
    teal: tr("Бірюзовий"),
    cyan: tr("Блакитний"),
    blue: tr("Синій"),
    indigo: tr("Індиго"),
    violet: tr("Фіолетовий"),
    pink: tr("Рожевий"),
  })[c] || c;
