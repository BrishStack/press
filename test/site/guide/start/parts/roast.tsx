import { For } from '@brishstack/js';
import { Select } from '@brishstack/ui/select';
import { names } from './names.js';

export default () => (
  <Select.Root defaultValue="Medium">
    <Select.Trigger aria-label="Roast" class="w-60" />
    <Select.Content>
      <For each={names}>{(name) => <Select.Item value={name}>{name}</Select.Item>}</For>
    </Select.Content>
  </Select.Root>
);
