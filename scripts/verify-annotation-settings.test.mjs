import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('defines Equipment 7-finish 3D card annotations, Post copyright/AI disclosure annotations, and group accent colors', () => {
  const yaml = fs.readFileSync('annotation-setting.yaml', 'utf8');
  assert.ok(yaml.includes('kind: Equipment\n'), 'Must define AnnotationSetting for kind: Equipment');
  assert.ok(yaml.includes('group: equipment.kunkunyu.com'), 'Must target equipment.kunkunyu.com group');
  for (const finish of [
    'holo-iridescent', 'holo', 'iridescent', 'pearl', 'sparkle', 'chrome', 'etched'
  ]) {
    assert.ok(yaml.includes(finish), `缺少装备 3D 卡面材质选项: ${finish}`);
  }
  for (const fieldName of ['card_finish', 'accent_glow', 'card_back_specs', 'focal_point']) {
    assert.ok(yaml.includes(`name: ${fieldName}`), `缺少装备注解字段: ${fieldName}`);
  }
  assert.ok(yaml.includes('kind: Post\n'), 'Must define AnnotationSetting for kind: Post');
  for (const postToken of ['creation_type', 'ai-assisted', 'repost', 'derivative', 'license_type', 'source_url', 'ai_disclosure_note',
    '$formkit: url']) {
    assert.ok(yaml.includes(postToken), `缺少文章创作与 AI 声明注解标识: ${postToken}`);
  }
  const documents = yaml.split(/^---$/m);
  for (const kind of ['MenuItem', 'Tag', 'Category', 'PhotoGroup', 'LinkGroup', 'EquipmentGroup']) {
    const doc = documents.find((d) => new RegExp(`\\bkind:\\s*${kind}\\b`).test(d));
    assert.ok(doc, `缺少 ${kind} AnnotationSetting 文档块`);
    if (kind !== 'MenuItem') {
      assert.ok(doc.includes('name: icon') && doc.includes('$formkit: iconify'), `${kind} 缺少 iconify 图标字段`);
      assert.ok(doc.includes('name: color') && doc.includes('$formkit: color'), `${kind} 缺少点缀色 color 字段`);
    }
  }
});
