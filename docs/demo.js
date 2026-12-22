// Offline fixtures for the real distribution bundle. No requests leave this page.
(() => {
  const fixtures = new Map();
  function add(sentence, text, pairs) {
    fixtures.set(sentence, { text, pairs: pairs.map(([source, target]) => ({ source, target })) });
  }
  add('A Room by the Sea', '海边的房间', [
    ['A Room', '房间'], ['by the Sea', '海边的']
  ]);
  add('The first ferry leaves the harbor at dawn.', '清晨，第一班渡轮驶出港口。', [
    ['The first', '第一班'], ['ferry', '渡轮'], ['leaves', '驶出'], ['the harbor', '港口'], ['at dawn', '清晨']
  ]);
  add('I turn the little radio off.', '我关掉小收音机。', [
    ['I', '我'], [['turn', 'off'], '关掉'], ['the little', '小'], ['radio', '收音机']
  ]);
  add('Through the open window, I can hear the waves.', '透过敞开的窗户，我能听到海浪声。', [
    ['Through', '透过'], ['the open', '敞开的'], ['window', '窗户'], ['I', '我'],
    ['can', '能'], ['hear', '听到'], ['the waves', '海浪声']
  ]);
  add('A gull circles the lighthouse.', '一只海鸥在灯塔上空盘旋。', [
    ['A', '一只'], ['gull', '海鸥'], ['circles', ['在', '上空盘旋']], ['the lighthouse', '灯塔']
  ]);
  add('The day begins.', '新的一天开始了。', [['The day', '新的一天'], ['begins', '开始了']]);
  const button = document.querySelector('#append');
  const paragraph = document.createElement('p');
  paragraph.textContent = 'A gull circles the lighthouse. The day begins.';
  button.onclick = () => {
    const exists = paragraph.isConnected;
    if (exists) paragraph.remove();
    else document.querySelector('article').append(paragraph);
    button.querySelector('span').textContent = exists ? '追加段落' : '移除段落';
    button.querySelector('svg').style.transform = exists ? 'rotate(45deg)' : '';
  };

  const url = 'https://demo.invalid/translate';
  window.GM_getValue = () => ({ service: 'custom', enabled: true, size: 80, gap: 11, accounts: { custom: { url } } });
  window.GM_setValue = () => {};
  window.GM_registerMenuCommand = () => {};
  window.GM_xmlhttpRequest = options => {
    const timer = setTimeout(() => {
      if (options.url !== url) return options.onerror();
      const { source, target, texts } = JSON.parse(options.data);
      if (!['auto', 'en'].includes(source) || target !== 'zh-Hans') return options.onload({ status: 400 });
      const translations = texts.map(text => fixtures.get(text) || text);
      options.onload({ status: 200, responseText: JSON.stringify({ translations }) });
    }, 30);
    return { abort: () => clearTimeout(timer) };
  };
})();
