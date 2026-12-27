"""개인용 배경음악 암호화: 음원을 MP3(96k)로 줄인 뒤 비밀번호로 잠가 docs/bgm/ 에 둔다.
원본은 저장소에 올리지 않는다. 브라우저(app.js)가 같은 비밀번호로 기기 안에서만 푼다.

사용: ITDA_PIN=비밀번호 .venv/bin/python tools/encrypt_bgm.py 01.mp3 02.mp3 ... (순서 = 역할)
  1번: 대기실(홈), 2번: 결과 화면, 3번~: 게임 중 번갈아 재생
형식: 파일마다 [IV 12바이트][AES-256-GCM 암호문], 키 = PBKDF2-SHA256(비밀번호, salt, ITER)
"""
import json, os, subprocess, sys, tempfile, hashlib
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ITER = 1_000_000
OUT = Path(__file__).resolve().parent.parent / 'docs' / 'bgm'

def main():
    pin = os.environ.get('ITDA_PIN', '')
    srcs = sys.argv[1:]
    if not pin or len(srcs) < 3:
        sys.exit('ITDA_PIN 환경변수와 음원 3개 이상이 필요해요.')
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.bin'):
        old.unlink()
    salt = os.urandom(16)
    key = hashlib.pbkdf2_hmac('sha256', pin.encode(), salt, ITER, 32)
    aes = AESGCM(key)
    def seal(data):
        iv = os.urandom(12)
        return iv + aes.encrypt(iv, data, None)
    tracks = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, src in enumerate(srcs, 1):
            m4a = Path(tmp) / f'{i}.mp3'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vn', '-map_metadata', '-1',
                            '-c:a', 'libmp3lame', '-b:a', '96k', str(m4a)], check=True)
            (OUT / f'{i}.bin').write_bytes(seal(m4a.read_bytes()))
            tracks.append(f'{i}.bin')
            print(f'{src} -> {i}.bin ({(OUT / f"{i}.bin").stat().st_size // 1024} KB)')
    manifest = {
        'v': 1, 'kdf': 'PBKDF2-SHA256', 'iter': ITER, 'salt': salt.hex(),
        'check': seal(b'itda-ok').hex(),
        'lobby': tracks[0], 'result': tracks[1], 'play': tracks[2:],
    }
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=1))
    print('manifest.json 작성 완료')

if __name__ == '__main__':
    main()
