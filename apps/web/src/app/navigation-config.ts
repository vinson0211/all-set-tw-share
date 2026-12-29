import { BarChart3, Droplets, History, Settings, Wallet } from "@lucide/svelte";
import type { Component } from "svelte";
import type { MobileSettingsView, PrimaryView } from "./types";

export interface NavigationItem {
  view: PrimaryView;
  label: string;
  pageTitle?: string;
  shortLabel: string;
  description: string;
  icon: Component;
}

export const navItems: NavigationItem[] = [
  {
    view: "overview",
    label: "總覽",
    shortLabel: "總覽",
    description: "淨資產、更新狀況與近期財務活動。",
    icon: BarChart3,
  },
  {
    view: "assets",
    label: "資產",
    pageTitle: "資產明細",
    shortLabel: "資產",
    description: "銀行、信用卡、投資與其他資產集中管理。",
    icon: Wallet,
  },
  {
    view: "budget",
    label: "預算",
    shortLabel: "預算",
    description: "先分配再花，花之前看每一類還剩多少。",
    icon: Droplets,
  },
  {
    view: "activity",
    label: "活動",
    shortLabel: "活動",
    description: "銀行、刷卡、投資與發票，依日期排在一起。",
    icon: History,
  },
  {
    view: "settings",
    label: "設定",
    shortLabel: "設定",
    description: "管理資料來源、同步時間、匯率與交易分類。",
    icon: Settings,
  },
];

export const mobilePrimaryViews: PrimaryView[] = [
  "overview",
  "assets",
  "budget",
  "activity",
];

export const mobileSettingsLabels: Record<
  MobileSettingsView,
  { label: string; description: string }
> = {
  "data-sources": {
    label: "資料來源",
    description: "管理來源狀態、登入資料與自動同步。",
  },
  "sync-notifications": {
    label: "同步與通知",
    description: "管理自動同步時間與通知。",
  },
  "exchange-rates": {
    label: "匯率",
    description: "查看資產換算使用的參考匯率。",
  },
  "classification-rules": {
    label: "分類",
    description: "以規則與 AI 自動分類銀行交易。",
  },
  "budget-settings": {
    label: "預算",
    description: "設定用完前的提醒、超支處理，以及另一位使用者能看哪些分頁。",
  },
  "ai-assistant": {
    label: "AI 助理",
    description:
      "讓 Codex、ChatGPT 等 AI 助理查詢財務資料、調整設定與更新資料。",
  },
  about: {
    label: "關於",
    description: "切換外觀，查看版本與系統資訊。",
  },
};
