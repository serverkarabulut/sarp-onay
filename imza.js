"use strict";
// Telefondaki Ed25519 anahtarıyla, bilgisayarın zaten doğruladığı SSH imza biçimi.
// Özel anahtar "dışarı aktarılamaz" olarak üretilir; hiçbir yere gönderilemez.
const Imza = (() => {
  const ALAN = "sarp-dijital-yerel-deneme-v1";
  const yazi = (s) => new TextEncoder().encode(s);
  const birlestir = (...p) => {
    const t = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
    let i = 0;
    for (const x of p) { t.set(x, i); i += x.length; }
    return t;
  };
  const sayi = (n) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const dizi = (veri) => {
    const b = typeof veri === "string" ? yazi(veri) : veri;
    return birlestir(sayi(b.length), b);
  };
  const b64 = (b) => btoa(String.fromCharCode(...b));

  const anahtarUret = () => crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);

  async function acikBlob(cift) {
    const ham = new Uint8Array(await crypto.subtle.exportKey("raw", cift.publicKey));
    return birlestir(dizi("ssh-ed25519"), dizi(ham));
  }
  const acikSatir = async (cift) => "ssh-ed25519 " + b64(await acikBlob(cift));
  async function parmakIzi(cift) {
    const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", await acikBlob(cift)));
    return "SHA256:" + b64(ozet).replace(/=+$/, "");
  }

  async function imzala(cift, metin) {
    const ozet = new Uint8Array(await crypto.subtle.digest("SHA-512", yazi(metin)));
    const sihir = yazi("SSHSIG");
    const imzalanan = birlestir(sihir, dizi(ALAN), dizi(""), dizi("sha512"), dizi(ozet));
    const ham = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, cift.privateKey, imzalanan));
    const blob = birlestir(sihir, sayi(1), dizi(await acikBlob(cift)), dizi(ALAN), dizi(""), dizi("sha512"),
      dizi(birlestir(dizi("ssh-ed25519"), dizi(ham))));
    return "-----BEGIN SSH SIGNATURE-----\n" + b64(blob).match(/.{1,70}/g).join("\n") +
      "\n-----END SSH SIGNATURE-----\n";
  }

  // Ekranda gösterilen her şey imzalanacak metnin kendisinden okunur.
  function istegiCoz(kayit) {
    const kabul = JSON.parse(kayit.kabul);
    const ret = JSON.parse(kayit.ret);
    for (const [m, karar] of [[kabul, "KABUL"], [ret, "RET"]]) {
      if (m.alan !== ALAN || m.karar !== karar || m.istek.id !== kayit.id || m.istek_sha256 !== kayit.ozet_sha256) {
        throw new Error("Bilgisayardan gelen istek tutarsız. Onaylamayın.");
      }
    }
    if (JSON.stringify(kabul.istek) !== JSON.stringify(ret.istek)) {
      throw new Error("Bilgisayardan gelen istek tutarsız. Onaylamayın.");
    }
    return kabul.istek;
  }

  return { ALAN, anahtarUret, acikSatir, parmakIzi, imzala, istegiCoz };
})();
if (typeof module !== "undefined") module.exports = Imza;
