export function isHostedAvatarOrNone(image: unknown, hostedAvatarUrlPrefix: string): boolean {
  return (
    image === undefined ||
    image === null ||
    (typeof image === "string" && image.startsWith(hostedAvatarUrlPrefix))
  );
}
