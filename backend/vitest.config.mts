import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // A tesztek a verziókövetett pillanatképet olvassák, de sosem írják
    env: { DB_READONLY: '1' },
  },
});
