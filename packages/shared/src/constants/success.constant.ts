export const success = {
  DELETED: "Deleted successfully",
  SAVED: "Saved successfully",
  UPDATED: "Updated successfully",
} as const;

export type SuccessMessage = (typeof success)[keyof typeof success];
