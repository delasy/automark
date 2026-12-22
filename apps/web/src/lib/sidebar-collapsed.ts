import { storageKeys } from "./storage-keys";

export const SIDEBAR_COLLAPSED_ATTRIBUTE = "data-sidebar-collapsed";

const key = JSON.stringify(storageKeys.sidebarCollapsed);
const attribute = JSON.stringify(SIDEBAR_COLLAPSED_ATTRIBUTE);

export const sidebarCollapsedScript = `try{if(localStorage.getItem(${key})==="true")document.documentElement.setAttribute(${attribute},"")}catch(e){}`;
