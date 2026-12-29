import {
  Baby,
  Banknote,
  Bus,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  House,
  Laptop,
  Plane,
  ReceiptText,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Ticket,
  Utensils,
  Zap,
} from "@lucide/svelte";

/** 籃子的名稱是自己取的，照名稱裡的字找圖示；排前面的優先。 */
const icons: [pattern: RegExp, icon: typeof Tag][] = [
  [/提款/, Banknote],
  [/餐|食|飲|菜/, Utensils],
  [/超市|日用/, ShoppingCart],
  [/購/, ShoppingBag],
  [/寶寶|育兒|CC/, Baby],
  [/交通|加油|停車/, Bus],
  [/旅/, Plane],
  [/醫|健康/, HeartPulse],
  [/教育|學/, GraduationCap],
  [/娛樂/, Ticket],
  [/人情|禮/, Gift],
  [/捐/, HandHeart],
  [/軟體|訂閱/, Laptop],
  [/居住|房/, House],
  [/繳費|水電|電信/, Zap],
  [/保險/, Shield],
  [/手續費|稅/, ReceiptText],
];

export const spendingIcon = (name: string) =>
  icons.find(([pattern]) => pattern.test(name))?.[1] ?? Tag;
