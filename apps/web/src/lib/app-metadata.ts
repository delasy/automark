import type { Metadata } from "next";
import { brandDescription, brandName } from "./brand";

export const appLayoutMetadata: Metadata = {
  title: { default: brandName, template: `%s · ${brandName}` },
  description: brandDescription,
};

export const appPageMetadata: Metadata = {
  title: brandName,
  description: brandDescription,
};

export const notFoundPageTitle = `Page not found · ${brandName}`;

export const notFoundPageMetadata: Metadata = {
  title: { absolute: notFoundPageTitle },
  description: `This URL does not exist on ${brandName}.`,
};
