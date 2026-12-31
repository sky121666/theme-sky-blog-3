export function parseYamlScalar(value) {
  const input = value.trim();
  if (input.startsWith('"')) {
    try {
      return JSON.parse(input);
    } catch {
      throw new Error(`无法解析 theme.yaml 字符串: ${input}`);
    }
  }
  if (input.startsWith("'") && input.endsWith("'")) {
    return input.slice(1, -1).replace(/''/g, "'");
  }
  return input.replace(/\s+#.*$/, '').trim();
}

export function parseThemeIdentity(yaml) {
  let section = '';
  let name = '';
  let version = '';

  for (const line of yaml.split(/\r?\n/)) {
    const topLevel = line.match(/^([A-Za-z][A-Za-z0-9_-]*):(?:\s|$)/);
    if (topLevel) {
      section = topLevel[1];
      continue;
    }
    const field = line.match(/^\s+([A-Za-z][A-Za-z0-9_-]*):\s*(.+?)\s*$/);
    if (!field) continue;
    if (section === 'metadata' && field[1] === 'name') name = parseYamlScalar(field[2]);
    if (section === 'spec' && field[1] === 'version') version = parseYamlScalar(field[2]);
  }

  if (!name) throw new Error('theme.yaml 缺少 metadata.name');
  if (!version) throw new Error('theme.yaml 缺少 spec.version');
  return { name, version };
}
