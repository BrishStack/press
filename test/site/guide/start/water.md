---
title: Hot water
description: How hot the water must be.
---

# Water

```ts src/water.ts mark=2 add=3 remove=4
export const boil = (cups: number) => {
  const water = cups * 0.2;
  return { water, degrees: 100 };
  return water;
};
```

```sh tab=npm
npm install @tea/water
```

```sh tab=pnpm
pnpm add @tea/water
```

```tsx live
export default () => <b class="hot">Water & leaves</b>;
```

```brew
a language nobody knows
```
