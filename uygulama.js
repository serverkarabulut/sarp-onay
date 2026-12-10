"use strict";
// Bütün metinler textContent ile yazılır; istek içindeki HTML çalışmaz.
const TURLER = {
  deneme: ["Deneme", "Gerçek bir işlem değildir."],
  canli_site: ["Canlı site değişikliği", "Site bozulabilir ya da ziyaretçiler hatalı içerik görebilir. Yedek olmadan yapılmamalı."],
  reklam_yayin: ["Reklam yayını", "Yayına giren reklam para harcar ve müşterinin adıyla herkese görünür."],
  butce: ["Bütçe değişikliği", "Harcama artabilir. Harcanan reklam parası geri alınamaz."],
  musteri_mesaji: ["Müşteri adına mesaj", "Gönderilen mesaj geri alınamaz ve müşterinin adıyla gider."],
  ucretli_api: ["Ücretli servis", "Ek ücret oluşturur. Abonelik kendiliğinden yenilenebilir."],
  silme: ["Silme", "Silinen veri geri gelmeyebilir."],
};

function el(etiket, ozellik, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik || {})) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  }
  for (const c of cocuklar.flat()) {
    if (c !== null && c !== undefined) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}
const goster = (...c) => document.getElementById("icerik").replaceChildren(...c);

function depo(islem, deger) {
  return new Promise((tamam, hata) => {
    const ac = indexedDB.open("sarp-onay", 1);
    ac.onupgradeneeded = () => ac.result.createObjectStore("kasa");
    ac.onerror = () => hata(ac.error);
    ac.onsuccess = () => {
      const t = ac.result.transaction("kasa", islem === "oku" ? "readonly" : "readwrite");
      const k = t.objectStore("kasa");
      const r = islem === "oku" ? k.get("anahtar") : k.put(deger, "anahtar");
      t.oncomplete = () => { tamam(r.result); ac.result.close(); };
      t.onerror = () => hata(t.error);
    };
  });
}

let cift = null;
const sunucu = () => localStorage.getItem("sunucu") || "";

function adresDuzelt(metin) {
  const u = new URL(metin.trim());
  if (u.protocol !== "https:" && u.hostname !== "127.0.0.1") throw new Error("Adres https:// ile başlamalı.");
  return u.origin;
}

async function gonder(yol, govde) {
  let y;
  try {
    y = await fetch(sunucu() + yol, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(govde), cache: "no-store", credentials: "omit" });
  } catch {
    throw new Error("Bilgisayara ulaşılamadı. Bilgisayar ve Sarp Onay penceresi açık olmalı.");
  }
  const veri = await y.json().catch(() => ({}));
  if (!y.ok) throw new Error(veri.hata || "İşlem yapılamadı.");
  return veri;
}

function kurulumEkrani() {
  const adres = el("input", { type: "url", placeholder: "https://", value: sunucu() });
  const kod = el("input", { inputmode: "numeric", maxlength: 8, autocomplete: "off", placeholder: "8 rakam" });
  const uyari = el("p", { class: "uyari", role: "alert" });
  const dugme = el("button", { onclick: async () => {
    dugme.disabled = true;
    uyari.textContent = "";
    try {
      localStorage.setItem("sunucu", adresDuzelt(adres.value));
      if (!cift) {
        cift = await Imza.anahtarUret();
        await depo("yaz", cift);
        if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
      } else if (await eslesmisMi()) {
        // Eşleşme bilgisayarda tamamlanmış ama sayfa erken kapanmışsa doğrudan listeye geç.
        localStorage.setItem("kuruldu", "1");
        return liste();
      }
      await gonder("/eslestir", { kod: kod.value.trim(), anahtar: await Imza.acikSatir(cift) });
      goster(el("div", { class: "kart" }, el("h1", {}, "Güvenlik kodunu karşılaştır"),
        el("p", {}, "Bilgisayardaki kod bununla aynıysa orada EŞLEŞTİ yazıp PIN belirle."),
        el("div", { class: "kod" }, await Imza.parmakIzi(cift))),
      el("button", { onclick: () => { localStorage.setItem("kuruldu", "1"); liste(); } }, "Bilgisayarda tamamladım"));
    } catch (h) {
      uyari.textContent = h.name === "NotSupportedError"
        ? "Bu tarayıcı gerekli imza yöntemini desteklemiyor. Telefonu güncelle." : h.message;
      dugme.disabled = false;
    }
  } }, "Telefonu eşleştir");
  goster(el("div", { class: "kart" }, el("h1", {}, "İlk kurulum"),
    el("p", {}, "Bilgisayarda Sarp Onay penceresini aç. Orada yazan kodu buraya gir."),
    el("label", {}, "Bilgisayarın güvenli adresi", adres),
    el("label", {}, "Eşleştirme kodu", kod), uyari, el("div", { class: "dugmeler" }, dugme)));
}

function istekKarti(kayit) {
  const istek = Imza.istegiCoz(kayit);
  const [tur, risk] = TURLER[istek.tur] || [istek.tur, "Risk bilinmiyor. Emin değilsen reddet."];
  const alan = (ad) => {
    const s = istek.ayrinti.split("\n").find((x) => x.startsWith(ad + ": "));
    return s ? s.slice(ad.length + 2) : "Belirtilmemiş";
  };
  const kalan = Math.max(0, Math.floor((istek.zaman + 86400 - Date.now() / 1000) / 3600));
  const satir = (ad, deger, sinif) => [el("dt", {}, ad), el("dd", { class: sinif }, deger)];
  return el("div", { class: "kart" }, el("span", { class: "tur" }, tur),
    el("div", { class: "musteri" }, istek.musteri),
    el("dl", {}, satir("İşlem", istek.ozet),
      satir("Mevcut değer", alan("Mevcut"), "deger"),
      satir("Önerilen değer", alan("Önerilen"), "deger yeni"),
      satir("Tahmini maliyet", istek.tahmini_ucret),
      satir("Bütün ayrıntılar", istek.ayrinti),
      satir("İsteyen", istek.isteyen),
      satir("Geçerlilik", kalan ? kalan + " saat kaldı" : "1 saatten az kaldı")),
    el("div", { class: "risk" }, el("strong", {}, "Risk: "), risk,
      alan("Risk") !== "Belirtilmemiş" ? " " + alan("Risk") : ""),
    el("div", { class: "dugmeler" },
      el("button", { class: "reddet", onclick: () => onayEkrani(kayit, false) }, "Reddet"),
      el("button", { class: "onayla", onclick: () => onayEkrani(kayit, true) }, "Onayla")));
}

function onayEkrani(kayit, onay) {
  const istek = Imza.istegiCoz(kayit);
  const pin = el("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 128 });
  const uyari = el("p", { class: "uyari", role: "alert" });
  const dugme = el("button", { class: onay ? "onayla" : "reddet", onclick: async () => {
    dugme.disabled = true;
    uyari.textContent = "";
    try {
      const { sonuc, aciklama } = await gonder("/karar", { id: kayit.id, ozet_sha256: kayit.ozet_sha256, onay,
        pin: pin.value, imza: await Imza.imzala(cift, onay ? kayit.kabul : kayit.ret) });
      pin.value = "";
      goster(el("div", { class: "kart" }, el("h1", {}, sonuc === "reddedildi" ? "Reddedildi" : "Onayın kaydedildi"),
        el("p", {}, sonuc === "reddedildi" ? "Bu işlem yapılmayacak."
          : "İşlem kendiliğinden yapılmaz. Kararın bilgisayarda kayıtlı."),
        aciklama ? el("p", {}, aciklama) : null),
      el("button", { onclick: liste }, "Listeye dön"));
    } catch (h) {
      uyari.textContent = h.message;
      dugme.disabled = false;
    }
  } }, onay ? "Onayı imzala" : "Reddi imzala");
  goster(el("div", { class: "kart onay-kutusu" },
    el("h1", {}, onay ? "Onaylıyor musun?" : "Reddediyor musun?"),
    el("p", {}, istek.musteri + " · " + istek.ozet),
    el("label", {}, "PIN", pin), uyari,
    el("div", { class: "dugmeler" }, el("button", { class: "sade", onclick: liste }, "Vazgeç"), dugme)));
  pin.focus();
}

async function listeIste() {
  const zaman = Math.floor(Date.now() / 1000);
  return gonder("/liste", { zaman, imza: await Imza.imzala(cift, `sarp-onay-liste\n${zaman}\n`) });
}
// Bilgisayar bu telefonun imzasını kabul ediyorsa eşleşme zaten tamamdır.
const eslesmisMi = () => listeIste().then(() => true, () => false);

async function liste() {
  goster(el("p", { class: "bos" }, "Yükleniyor..."));
  try {
    const { istekler } = await listeIste();
    goster(el("h1", {}, istekler.length ? istekler.length + " bekleyen onay" : "Onaylar"),
      ...(istekler.length ? istekler.map(istekKarti) : [el("p", { class: "bos" }, "Bekleyen onay yok.")]),
      el("button", { class: "sade", onclick: liste }, "Yenile"));
  } catch (h) {
    goster(el("div", { class: "kart" }, el("h1", {}, "Bağlanılamadı"), el("p", { class: "uyari" }, h.message)),
      el("div", { class: "dugmeler" }, el("button", { onclick: liste }, "Tekrar dene"),
        el("button", { class: "sade", onclick: kurulumEkrani }, "Kurulum")));
  }
}

(async () => {
  if (!window.isSecureContext || !crypto.subtle) {
    goster(el("p", { class: "uyari" }, "Bu sayfa güvenli (https) adresten açılmalı."));
    return;
  }
  cift = (await depo("oku")) || null;
  if (cift && localStorage.getItem("kuruldu")) liste();
  else kurulumEkrani();
})();
