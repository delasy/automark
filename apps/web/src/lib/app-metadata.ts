import type { Metadata } from "next";
import { brandDescription, brandName, brandWordmark } from "./brand";

export const appLayoutMetadata: Metadata = {
  title: { default: brandWordmark, template: `%s · ${brandWordmark}` },
  description: brandDescription,
};

export const appPageMetadata: Metadata = {
  title: brandWordmark,
  description: brandDescription,
};

export const notFoundPageTitle = `Page not found · ${brandName}`;

export const notFoundPageMetadata: Metadata = {
  title: { absolute: notFoundPageTitle },
  description: `This URL does not exist on ${brandName}.`,
};
