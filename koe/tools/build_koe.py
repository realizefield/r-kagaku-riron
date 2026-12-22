"""四国めたんのポップ解説を作る。
使い方: python3 koe/tools/build_koe.py [--no-audio] [--kana 出力ファイル]
 - daihon/*.txt（台本）を読み、koe/kaisetsu.js と koe/audio/*.mp3 を作る
 - 音声は VOICEVOX エンジン(127.0.0.1:50021)の四国めたん ノーマル(id=2)。読む文が同じなら作り直さない
台本の書き方
  @s1          単元ID
  S せりふ      ここから新しい場面。{表示:よみ} で読みを指定できる
  B / B2 板書   *強調* は黄色、$...$ は数式
  F F01        アプリの図（FIG のID）
  T 語;語|説明  ポップで出す重要語句（説明を省くと、その単元の「暗記ワード」を使う）
  Q 問い|正解|ほか|ほか|ヒント
  C            次の場面から板書を消す
"""
import queue, sys, os, re, json, glob, hashlib, subprocess, tempfile, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); KOE = os.path.dirname(HERE)
# エンジンを複数立てると速い（例 KOE_PORTS=50021,50022,50023）
PORTS = os.environ.get('KOE_PORTS', '50021').split(','); API = 'http://127.0.0.1:' + PORTS[0]; SPK = 2

# 読みまちがえやすい語（エンジンのユーザー辞書に登録する）
READ = json.load(open(os.path.join(HERE, 'yomi.json'), encoding='utf-8'))
EN_UNITS = ('c8', 'c9')          # 「塩」を「エン」と読む単元（ほかは「しお」）
SUP = str.maketrans('⁰¹²³⁴⁵⁶⁷⁸⁹⁻', '0123456789-')

def yomi(uid, s):
    t = re.sub(r'\{([^{}:]+):([^{}]+)\}', r'\2', s)
    def p10(m):
        e = m.group(1).translate(SUP)
        return '10の' + ('マイナス' if e[0] == '-' else '') + e.lstrip('-') + '乗'
    t = re.sub(r'10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)', p10, t).replace('×', 'かける').replace('K′', 'ケーダッシュ')
    t = re.sub(r'(?<=\d)[Kk]ケルビン', 'ケルビン', t)
    if uid in EN_UNITS:
        t = re.sub(r'(?<![食岩])塩(?![酸基素化類水])', 'エン', t)
    return t

# 字幕での書き方（読みはカタカナのまま、画面では記号で見せる）
SHOW = [('デルタエイチ', 'ΔH'), ('ケーダブリュー', 'Kw'), ('ケーダッシュ', 'K′'), ('ケーエフ', 'Kf'), ('ケーエー', 'Ka'), ('ケービー', 'Kb'), ('ケーピー', 'Kp'),
        ('ケーエム', 'Km'), ('エムシー', 'mc'), ('シーアールティー', 'cRT'), ('パイブイ', 'ΠV'), ('パイ', 'Π'), ('アルファ', 'α')]
def show(uid, s):
    t = re.sub(r'\{([^{}:]+):([^{}]+)\}', r'\1', s)
    for a, b in SHOW: t = t.replace(a, b)
    t = t.replace('デルタティー', 'ΔT' if uid[0] == 'h' else 'Δt')
    t = re.sub(r'ルート(?=[0-9a-zA-Z])', '√', t); t = re.sub(r'ログ(?=[0-9])', 'log', t)
    # せりふは読みやすさのためひらがな、字幕は漢字で見せる
    t = re.sub(r'へ(?=[るりらっ][ぁ-んァ-ヶ一-龠。、]|る|ります)', '減', t)
    for a, b in (('ふえ', '増え'), ('ふや', '増や'), ('くらべ', '比べ'), ('まちがえ', '間違え'), ('ちがい', '違い'), ('ちがう', '違う'), ('ちがっ', '違っ'), ('こえ', '超え'), ('たくわえ', '蓄え'), ('さがす', '探す')): t = t.replace(a, b)
    return re.sub(r'[ 　]*イコール[ 、　]*', ' ＝ ', t)

def parse():
    units = {}; cur = None; clr = False
    for f in sorted(glob.glob(os.path.join(HERE, 'daihon', '*.txt'))):
        for n, line in enumerate(open(f, encoding='utf-8'), 1):
            line = line.rstrip('\n')
            if not line.strip(): continue
            if line[0] == '@': uid = line[1:].strip(); cur = units.setdefault(uid, []); clr = False; continue
            k, _, v = line.partition(' ')
            if k == 'C': clr = True; continue
            if k == 'S':
                cur.append({'say': show(uid, v), '_y': v})
                if clr: cur[-1]['clr'] = 1; clr = False
                continue
            s = cur[-1]
            if k in ('B', 'B2'):
                h = re.sub(r'\*([^*]+)\*', r'<span class="y">\1</span>', v)
                s['b'] = s['b'] + '<br>' + h if 'b' in s else h
            elif k == 'F': s['f'] = v.strip()
            elif k == 'T': s['t'] = [x.split('|') for x in v.split(';')]
            elif k == 'Q':
                a = v.split('|'); assert len(a) == 5, (f, n, a)
                s['q'] = {'ask': a[0], 'opts': a[1:4], 'hint': a[4]}
            else: raise SystemExit('%s:%d わからない行 %s' % (f, n, line))
    return units

def check(units):
    """図のID・重要語句・数式の書きもれを、アプリ本体のデータと照らし合わせる"""
    src = open(os.path.join(os.path.dirname(KOE), 'index.html'), encoding='utf-8').read()
    i = src.index('const UNITS =') + 13
    U = {u['id']: u for u in json.JSONDecoder().raw_decode(src[i:].lstrip())[0]}
    bad = ['台本がない単元 ' + u for u in U if u not in units] + ['アプリにない単元 ' + u for u in units if u not in U]
    for uid, st in units.items():
        keys = {x['k'] for x in U[uid]['mn']}
        if not any('q' in s for s in st): bad.append(uid + ' 問いがない')
        for s in st:
            for t in s.get('t', []):
                if len(t) == 1 and t[0] not in keys: bad.append('%s 暗記ワードにない語 %s / %s' % (uid, t[0], sorted(keys)))
            if 'f' in s and not re.search(r'["\s,{(\[.]%s["\s:\]=]' % s['f'], src[:src.index('const UNITS =')] + ''): bad.append(uid + ' 図がない ' + s['f'])
            if s.get('b', '').count('$') % 2: bad.append(uid + ' $ の数が合わない ' + s['b'])
    return bad

def post(path, data=None, api=None):
    r = urllib.request.Request((api or API) + path, data=data, headers={'Content-Type': 'application/json'}, method='POST')
    return urllib.request.urlopen(r).read()

def dictionary():
    have = {v['surface']: (k, v) for k, v in json.loads(urllib.request.urlopen(API + '/user_dict').read()).items()}
    for w, y in READ.items():
        fw = ''.join(chr(ord(c) + 0xFEE0) if '!' <= c <= '~' else c for c in w)
        if fw in have and have[fw][1]['pronunciation'] == y: continue
        q = urllib.parse.urlencode({'surface': w, 'pronunciation': y, 'accent_type': 0, 'priority': 9})
        if fw in have:
            urllib.request.urlopen(urllib.request.Request(API + '/user_dict_word/%s?%s' % (have[fw][0], q), method='PUT')).read()
        else: post('/user_dict_word?' + q)

def query(text): return json.loads(post('/audio_query?speaker=%d&text=%s' % (SPK, urllib.parse.quote(text))))

FREE = queue.Queue()
for _p in PORTS: FREE.put(_p)

def synth(job):
    fn, text = job
    q = query(text); q['speedScale'] = 1.03; q['prePhonemeLength'] = 0.05; q['postPhonemeLength'] = 0.15
    port = FREE.get()
    api = 'http://127.0.0.1:' + port
    try: wav = post('/synthesis?speaker=%d' % SPK, json.dumps(q).encode(), api=api)
    finally: FREE.put(port)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        f.write(wav); f.flush()
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f.name, '-ac', '1', '-ar', '24000', '-b:a', '40k', os.path.join(KOE, 'audio', fn)], check=True)

def main():
    units = parse(); bad = check(units)
    if bad: raise SystemExit('\n'.join(bad))
    texts = {}
    for uid, st in units.items():
        for i, s in enumerate(st): texts['%s_%d.mp3' % (uid, i)] = yomi(uid, s.pop('_y'))
    if '--kana' in sys.argv:
        dictionary()
        with ThreadPoolExecutor(4) as ex: ks = list(ex.map(lambda t: query(t)['kana'], texts.values()))
        open(sys.argv[sys.argv.index('--kana') + 1], 'w', encoding='utf-8').write(
            '\n'.join('%s\t%s\n\t%s' % (f, t, re.sub(r"['/_]", '', k)) for (f, t), k in zip(texts.items(), ks)))
        return
    if '--no-audio' not in sys.argv:
        dictionary(); ad = os.path.join(KOE, 'audio'); os.makedirs(ad, exist_ok=True)
        mfp = os.path.join(ad, 'manifest.json'); old = json.load(open(mfp, encoding='utf-8')) if os.path.exists(mfp) else {}
        # 読みの直し（辞書）も変化として見つけるため、文と辞書の該当語を合わせて比べる
        sig = {f: t + ''.join('|%s=%s' % (w, y) for w, y in READ.items() if w in t) for f, t in texts.items()}
        jobs = [(f, t) for f, t in texts.items() if old.get(f) != sig[f] or not os.path.exists(os.path.join(ad, f))]
        print('作る音声', len(jobs), '/', len(texts), flush=True)
        with ThreadPoolExecutor(len(PORTS) + 1) as ex:
            for n, _ in enumerate(ex.map(synth, jobs), 1):
                old[jobs[n - 1][0]] = sig[jobs[n - 1][0]]
                if n % 10 == 0: json.dump(old, open(mfp, 'w', encoding='utf-8'), ensure_ascii=False, indent=0); print(n, flush=True)
        for f in os.listdir(ad):
            if f.endswith('.mp3') and f not in texts: os.unlink(os.path.join(ad, f))
        json.dump(sig, open(mfp, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    # 音声を作り直したときに、端末に残った古い音声を使わせないための印
    for uid, st in units.items():
        for i, s in enumerate(st): s['v'] = hashlib.md5(texts['%s_%d.mp3' % (uid, i)].encode()).hexdigest()[:6]
    body = ',\n'.join('%s:%s' % (u, json.dumps(st, ensure_ascii=False, separators=(',', ':'))) for u, st in units.items())
    open(os.path.join(KOE, 'kaisetsu.js'), 'w', encoding='utf-8').write('/* build_koe.py が台本から作るファイル（直すときは koe/tools/daihon/） */\nwindow.KAISETSU={\n%s\n};\n' % body)
    print('単元', len(units), '場面', sum(map(len, units.values())))

if __name__ == '__main__': main()
