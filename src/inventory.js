/** What can be carried and used. `count` is how many the hero starts with, and has again after respawning. */
export const ITEMS = {
  aether: { name: 'Aether', count: 10, heal: 45 },
};

export function createInventory() {
  const counts = {};
  const useListeners = [];
  const changeListeners = [];
  const changed = () => changeListeners.forEach((listener) => listener());

  function refill() {
    for (const [id, { count }] of Object.entries(ITEMS)) counts[id] = count;
    changed();
  }
  refill();

  /** Use one up; its effect is up to whoever listens. False if there are none left. */
  function use(id) {
    if (!counts[id]) return false;
    counts[id]--;
    useListeners.forEach((listener) => listener(ITEMS[id]));
    changed();
    return true;
  }

  return {
    use, refill,
    count: (id) => counts[id],
    onUse: (listener) => { useListeners.push(listener); },
    onChange: (listener) => { changeListeners.push(listener); },
  };
}
