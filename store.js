// ブラウザ内保存(設定・登録・履歴など)
const PREFIX = "atn.";
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + k)) ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(PREFIX + k, JSON.stringify(v));
  } catch {}
};

export const settings = {
  theme: "dark", accent: "#ff3b4e", mode: "auto", source: "auto", autoplay: true, ambient: true, speed: 1,
  ...read("settings", {}),
};
export const saveSettings = () => write("settings", settings);

export const list = (name) => read(name, []);
export const has = (name, id) => list(name).some((x) => x.id === id);
export const add = (name, item, max = 200) =>
  write(name, [item, ...list(name).filter((x) => x.id !== item.id)].slice(0, max));
export const remove = (name, id) => write(name, list(name).filter((x) => x.id !== id));
export const toggle = (name, item) => {
  const on = !has(name, item.id);
  on ? add(name, item) : remove(name, item.id);
  return on;
};
export const clear = (name) => write(name, []);

export const position = (id) => read("pos", {})[id];
export const savePosition = (id, t, d) => {
  const all = read("pos", {});
  delete all[id];
  all[id] = { t, d };
  const keys = Object.keys(all);
  if (keys.length > 200) delete all[keys[0]];
  write("pos", all);
};
