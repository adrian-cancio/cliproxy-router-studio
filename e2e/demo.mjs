// Start a throwaway proxy with fake data and leave it running until Ctrl-C.
import { BASE, DIR, MGMT_KEY, start } from './harness.mjs';

const proxy = await start();
console.log(`Router Studio demo (fake data, files in ${DIR})
  Page:           ${BASE}/v0/resource/plugins/router-studio/ui
  Management key: ${MGMT_KEY}
Press Ctrl-C to stop.`);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await proxy.stop();
    process.exit(0);
  });
}
