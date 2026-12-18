SIVANYA FANCY WORLD – Firebase Website

உள்ளடக்கம்:
- Customer product listing (Firestore-இல் இருந்து)
- Search
- WhatsApp order button: +91 63816 30682
- Owner email/password login
- Owner product add
- Owner orders view + Completed status

முக்கியமாக:
1. Firebase Console > Authentication > Sign-in method-ல் Email/Password Enabled இருக்க வேண்டும்.
2. Authentication > Users பகுதியில் sivanyafancyworld@gmail.com என்ற Owner user-க்கு வலுவான password அமைக்கவும். Password-ஐ Website code-ல் எழுத வேண்டாம்.
3. Firestore collections பெயர்கள் case-sensitive: Products மற்றும் orders.
4. Products document fields: name (string), category (string), price (number), stock (integer), imageUrl (string).
5. Orders document fields: customerName, phone, productName, status, total. இந்த website இப்போது WhatsApp வழியாக order செய்தியைத் திறக்கிறது; Firestore order create form இன்னும் சேர்க்கப்படவில்லை.
6. Firebase Storage இந்த website-க்கு கட்டாயமில்லை; படங்களுக்கு நேரடி https image URL பயன்படுத்தலாம்.
7. Website-ஐ local file-ஆக திறப்பதற்குப் பதிலாக Firebase Hosting அல்லது வேறு HTTPS hosting-ல் deploy செய்ய வேண்டும்.
8. Security Rules-ஐ பரிசோதிக்காமல் public-ஆக deploy செய்ய வேண்டாம்.

Firebase Config ஏற்கெனவே app.js-ல் சேர்க்கப்பட்டுள்ளது. இது Web App config; Service Account private key அல்ல.
