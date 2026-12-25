# Live examples

They run above their code.

```tsx live
import { Button } from '@brishstack/ui/button';

export default () => <Button variant="primary">Pour</Button>;
```

## From a file

A list of roasts, in `roast.tsx`:

```tsx live from=parts/roast.tsx height=260
import { Select } from '@brishstack/ui/select';
import { names } from './names.js';
```

## In a frame

```jsx live=frame height=120
export default () => <h1 class="text-2xl font-bold underline">A page of its own</h1>;
```

## In a list, and in tabs

1. Count the cups:

   ```tsx cups.tsx tab=Cups live
   import { signal } from '@brishstack/js';
   import { Button } from '@brishstack/ui/button';
   import { word } from './word.js';

   const [cups, setCups] = signal(0);
   export default () => <Button onClick={() => setCups(cups() + 1)}>{cups()} {word}</Button>;
   ```

   ```ts word.ts tab=Word
   export const word = 'cups';
   ```
