const express = require('express');
const cors    = require('cors');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Route de test
app.get('/', (req, res) => {
  res.json({ status: 'CivilScan API operationnelle ✅' });
});

// Route analyse image
app.post('/analyser', async (req, res) => {
  const { base64, mediaType } = req.body;
  if (!base64 || !mediaType) return res.status(400).json({ error: 'base64 et mediaType requis' });

  const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_KEY) return res.status(500).json({ error: 'Cle API manquante sur le serveur' });

  const prompt = `Tu es un expert en lecture d'actes de naissance officiels gabonais et francophones.

ETAPE 1 — Retranscris TOUT le texte visible dans ce document, mot pour mot, ligne par ligne.

ETAPE 2 — Extrais les informations selon ces reperes EXACTS :
- "N°" → numero d'acte
- "Le (1)" → date de naissance EN TOUTES LETTRES → convertis en YYYY-MM-DD
- "Nomme : (3)" ou "Nommee : (3)" → nom et prenom enfant. Nomme=Masculin, Nommee=Feminin
- "Ne de : (4)" ou "Nee de : (4)" → nom complet du pere
- "Et de :" → nom complet de la mere
- lieu → commune ou ville de naissance
- date de declaration → si presente → YYYY-MM-DD

Reponds avec ce format EXACT :
TEXTE_BRUT:
[tout le texte ici]
---JSON---
{"nom":"","prenom":"","sexe":"Masculin ou Feminin","date_naissance":"YYYY-MM-DD","date_declaration":"YYYY-MM-DD","lieu_naissance":"","nom_pere":"","nom_mere":"","numero_acte":"","notes":""}`;

  try {
    const block = mediaType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } }
      : { type: 'image',    source: { type: 'base64', media_type: mediaType, data: base64 } };

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model:      'claude-sonnet-4-20250514',
        max_tokens: 3000,
        messages:   [{ role: 'user', content: [block, { type: 'text', text: prompt }] }],
      }),
    });

    const data = await response.json();
    if (data.error) return res.status(400).json({ error: data.error.message });

    const full = data.content.map(c => c.text || '').join('');
    let rawText = full, extracted = {};

    if (full.includes('---JSON---')) {
      const parts = full.split('---JSON---');
      rawText = parts[0].replace(/^TEXTE_BRUT:\s*/i, '').trim();
      try {
        const j  = parts[1] || '';
        const s  = j.indexOf('{');
        const e  = j.lastIndexOf('}');
        if (s !== -1 && e !== -1) extracted = JSON.parse(j.slice(s, e + 1));
      } catch {}
    }

    res.json({ rawText, extracted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log('Serveur CivilScan demarre sur le port ' + PORT));
