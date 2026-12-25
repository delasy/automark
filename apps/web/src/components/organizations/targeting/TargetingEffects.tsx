interface TargetingEffectsProps {
  effects: readonly string[];
}

export function TargetingEffects({ effects }: Readonly<TargetingEffectsProps>) {
  return (
    <>
      When you save:
      <ul className="mt-1 flex list-disc flex-col gap-1 pl-4.5">
        {effects.map((effect) => (
          <li className="text-pretty wrap-anywhere" key={effect}>
            {effect}
          </li>
        ))}
      </ul>
    </>
  );
}
