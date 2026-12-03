Hakim Cloud Gaming

TELEFONDA / SUNUCUSUZ ONIZLEME:
  onizleme.html dosyasini tarayicida ac. Tek dosyadir, baska dosya gerekmez.
  Sunucu yoksa hesaplar sadece o cihazda tutulur (gercek hesap sistemi degil).

PC'DE GERCEK SISTEM:
1) Node 22 veya uzeri kur
2) Klasorde: WEBHOOK_SECRET=guclu-bir-sifre node server.js
   (Google girisi icin ek olarak GOOGLE_CLIENT_ID=... ver)
3) Tarayicida http://localhost:3000

Google girisi: Google Cloud Console'da OAuth istemci kimligi (Web) olustur,
izinli kaynak olarak site adresini ekle, kimligi GOOGLE_CLIENT_ID olarak ver.
Odeme: server.js icinde /api/checkout ve /api/payment/webhook bolumlerini
iyzico veya PayTR dokumanina gore bagla.
