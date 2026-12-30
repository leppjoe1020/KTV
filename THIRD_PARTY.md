# 使用的開放原始碼

| 檔案 | 來源 | 授權 |
|---|---|---|
| js/vendor/signalsmith-stretch.js | Signalsmith Stretch 1.3.2（npm `signalsmith-stretch`），升降 Key | MIT |
| js/vendor/qrcode.js | qrcode-generator 2.0.4（npm），產生 QR | MIT |
| js/vendor/schnorr.js | @noble/secp256k1 3.3.0（npm，只取 schnorr 簽章），443 線路用 | MIT |

其餘程式為本專案自行撰寫。測試聲音與影片由 test/synth.js 現場合成，不含任何真實歌曲或歌詞。

手機點歌 443 線路的公用轉運站名單，取自 Trystero 0.27.0（MIT）的預設名單，只用到網址。
