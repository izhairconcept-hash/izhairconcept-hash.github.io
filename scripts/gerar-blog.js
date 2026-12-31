import fs from 'fs';

const API_KEY = process.env.GEMINI_API_KEY;
const PAUTAS_PATH = './blog/pautas.json';
const TEMPLATE_PATH = './blog/template-post.html';
const DOMAIN = 'https://izhairconcept.com.br';
const MODELOS_FALLBACK = [
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
  'gemini-flash-latest'
];

function esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function sanitizarSlug(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatarDataBR(dataIso) {
  const [ano, mes, dia] = dataIso.split('-');
  return `${dia}/${mes}/${ano}`;
}

function montarTitleTag(titulo) {
  const limpo = String(titulo || '').replace(/\s*\|\s*iz\s+hair.*$/i, '').trim();
  if (`${limpo} | IZ Hair Concept`.length <= 64) return `${limpo} | IZ Hair Concept`;
  if (`${limpo} | IZ Hair BH`.length <= 64) return `${limpo} | IZ Hair BH`;
  return `${limpo.slice(0, 50).replace(/\s+\S*$/, '')} | IZ Hair BH`;
}

function escolherCapaParaPost(slugOuTexto, titulo) {
  const s = String(slugOuTexto || '').toLowerCase();
  if (/(loiro|mecha|platinad|descolora)/.test(s)) {
    return {
      webp: '/images/loiro-premium-funcionarios.webp',
      jpg: '/images/loiro-premium-funcionarios.JPG',
      alt: `${titulo} — Mechas e loiros saudáveis no IZ Hair Concept, bairro Funcionários, BH`,
      caption: 'Loiros saudáveis e diagnóstico capilar no IZ Hair Concept — Rua Piauí, 1285, Funcionários, BH.'
    };
  }
  if (/(morena|iluminada|balayage)/.test(s)) {
    return {
      webp: '/images/morena-iluminada-bh.webp',
      jpg: '/images/morena-iluminada-bh.JPG',
      alt: `${titulo} — Morena iluminada personalizada no IZ Hair Concept em Belo Horizonte`,
      caption: 'Morena iluminada com proteção da fibra capilar no IZ Hair Concept, próximo à Savassi.'
    };
  }
  if (/(ruivo|colora|branco|decapag|correcao|preto-para)/.test(s)) {
    return {
      webp: '/images/coloracao-ruivo-concept.webp',
      jpg: '/images/coloracao-ruivo-concept.JPG',
      alt: `${titulo} — Colorimetria avançada e ruivos no IZ Hair Concept, Funcionários, BH`,
      caption: 'Colorimetria personalizada e selagem ácida pós-química no IZ Hair Concept, BH.'
    };
  }
  if (/(maquiagem|make)/.test(s)) {
    return {
      webp: '/images/maquiagem-social-premium.webp',
      jpg: '/images/maquiagem-social-premium.JPG',
      alt: `${titulo} — Maquiagem social profissional no IZ Hair Concept, Funcionários, BH`,
      caption: 'Maquiagem social de alta fixação para festas e eventos no IZ Hair Concept, BH.'
    };
  }
  if (/(alinhamento|progressiva|acidifica|reconstru|cronograma|botox|selagem)/.test(s)) {
    return {
      webp: '/images/mechas-loiras-saudaveis.webp',
      jpg: '/images/mechas-loiras-saudaveis.JPG',
      alt: `${titulo} — Tratamentos capilares e alinhamento sem formol no IZ Hair Concept, BH`,
      caption: 'Protocolos de saúde da fibra e brilho espelhado no IZ Hair Concept — Funcionários, BH.'
    };
  }
  return {
    webp: '/images/izabella-miranda-especialista.webp',
    jpg: '/images/izabella-miranda-especialista.JPG',
    alt: `${titulo} — Izabella Miranda no IZ Hair Concept, bairro Funcionários, Belo Horizonte`,
    caption: 'Atendimento personalizado por Izabella Miranda no IZ Hair Concept — Rua Piauí, 1285, Funcionários, BH.'
  };
}

function montarFaqSchema(faqs) {
  if (!Array.isArray(faqs) || faqs.length === 0) return '';
  return JSON.stringify({
    "@type": "FAQPage",
    "mainEntity": faqs.map(item => ({
      "@type": "Question",
      "name": item.pergunta,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": item.resposta
      }
    }))
  });
}

async function chamarGemini(prompt) {
  let ultimoErro = '';

  for (let rodada = 1; rodada <= 2; rodada++) {
    for (const modelo of MODELOS_FALLBACK) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json' }
            })
          }
        );

        if (response.ok) {
          const data = await response.json();
          if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
            console.log(`Gerado com sucesso usando ${modelo} (rodada ${rodada}).`);
            return JSON.parse(data.candidates[0].content.parts[0].text);
          }
          ultimoErro = 'Resposta sem conteúdo válido.';
        } else {
          ultimoErro = `HTTP ${response.status} em ${modelo}`;
        }
      } catch (erroRede) {
        ultimoErro = `${erroRede.message} em ${modelo}`;
      }

      console.warn(`Modelo ${modelo} indisponível (${ultimoErro}). Tentando próximo modelo...`);
      await esperar(4000);
    }

    if (rodada < 2) {
      console.log('Todos os modelos em pico. Aguardando 15 segundos antes de nova rodada...');
      await esperar(15000);
    }
  }

  throw new Error(`Falha após tentar todos os modelos de reserva: ${ultimoErro}`);
}

async function gerarNovaPautaInedita(pautasExistentes) {
  const historicoTitulos = pautasExistentes
    .map(p => `- ${p.titulo || p.tema}`)
    .join('\n');

  const proximoId = pautasExistentes.length > 0
    ? Math.max(...pautasExistentes.map(p => p.id || 0)) + 1
    : 1;

  const promptPauta = `
Você é o editor-chefe de conteúdo do salão boutique "IZ Hair Concept" (Rua Piauí, 1285 - Funcionários, Belo Horizonte - MG, próximo à Savassi).
Crie UMA nova pauta editorial inédita, técnica e útil com forte intenção de busca local em Belo Horizonte.

Serviços permitidos: mechas e loiros saudáveis, morena iluminada, coloração, ruivos, cobertura de brancos, tricologia e terapia capilar, alinhamento térmico sem formol, botox capilar, selagem, cronograma capilar, acidificação, corte feminino com visagismo, escova modelada, maquiagem social profissional (festas, formaturas, madrinhas), unhas em gel, fibra de vidro, blindagem, manicure, pedicure e spa dos pés.
PROIBIDO ESTRITAMENTE: Nunca gere temas sobre noivas, dia da noiva, pré-wedding, design de sobrancelhas ou micropigmentação.
NATURALIDADE EDITORIAL: Escreva em português natural, técnico e sem clichês de marketing.

Artigos JÁ PUBLICADOS (NÃO repita temas nem variações parecidas):
${historicoTitulos || 'Nenhum artigo publicado ainda.'}

Responda EXCLUSIVAMENTE com um JSON válido neste formato:
{
  "tema": "Título editorial técnico e claro (60 a 100 caracteres)",
  "keyword": "palavra-chave principal do serviço com 2 a 4 palavras sem acentos"
}
`;

  const novaIdeia = await chamarGemini(promptPauta);

  return {
    id: proximoId,
    status: 'pendente',
    tema: novaIdeia.tema,
    keyword: novaIdeia.keyword
  };
}

function escolherPaginaServico(slugOuTexto) {
  const s = String(slugOuTexto || '').toLowerCase();
  if (/(loiro|mecha|platinad|descolora)/.test(s)) {
    return { href: '/mechas-loiros-bh/', label: 'Conheça nosso serviço de Mechas e Loiros Saudáveis no Funcionários, BH' };
  }
  if (/(morena|iluminada|balayage)/.test(s)) {
    return { href: '/morena-iluminada-bh/', label: 'Conheça nosso serviço de Morena Iluminada no Funcionários, BH' };
  }
  if (/(colora|ruivo|branco|decapag|correcao|preto-para)/.test(s)) {
    return { href: '/coloracao-ruivos-bh/', label: 'Conheça nossos serviços de Coloração, Ruivos e Cobertura de Brancos em BH' };
  }
  if (/(corte|visagismo|escova|wolf-cut|franja)/.test(s)) {
    return { href: '/corte-escova-bh/', label: 'Conheça nosso serviço de Corte Feminino com Visagismo e Escova em BH' };
  }
  if (/(alinhamento|progressiva|botox|selagem|cronograma|acidifica|reconstru|nutricao)/.test(s)) {
    return { href: '/alinhamento-tratamentos-bh/', label: 'Conheça nossos serviços de Alinhamento Sem Formol, Botox e Tratamentos em BH' };
  }
  if (/(unha|manicure|esmalta|blindagem|fibra|pedicure|podologia|spa-dos-pes)/.test(s)) {
    return { href: '/unhas-em-gel-bh/', label: 'Conheça nossos serviços de Unhas em Gel, Blindagem e Spa dos Pés em BH' };
  }
  if (/(maquiagem|make)/.test(s)) {
    return { href: '/maquiagem-bh/', label: 'Conheça nosso serviço de Maquiagem Social Profissional no Funcionários, BH' };
  }
  return { href: '/tricologia-bh/', label: 'Conheça nossa Tricologia e Terapia Capilar no Funcionários, BH' };
}

async function gerarArtigo(pauta) {
  const servicoAlvo = escolherPaginaServico(`${pauta.tema} ${pauta.keyword}`);
  const promptArtigo = `
Você é a redatora-chefe técnica do salão boutique "IZ Hair Concept", comandado por Izabella Miranda (cabeleireira e tricologista com +15 anos de experiência), localizado na Rua Piauí, 1285 - Funcionários, Belo Horizonte - MG (próximo à Savassi, Lourdes e Serra), com nota 5,0 no Google (52 avaliações).

Escreva um GUIA COMPLETO, PROFUNDO E TÉCNICO sobre: "${pauta.tema}".
Tema central: "${pauta.keyword}".

REGRAS OBRIGATÓRIAS DE QUALIDADE (ANTI-ROBÔ, E-E-A-T, SEO & GEO):
1. PROFUNDIDADE REAL: O campo "conteudo_html" deve ter entre 950 e 1.350 palavras, com explicação técnica clara (pH, porosidade, fundo de clareamento, estrutura do fio/unha/pele, manutenção realista, erros comuns e recomendações práticas).
2. ZERO KEYWORD STUFFING: NUNCA repita a keyword literalmente sem preposição (como "manicure funcionarios bh" ou "morena iluminada funcionarios bh"). Escreva português impecável, fluido e natural.
3. PROIBIDO CLICHÊS DE IA: Nunca use "transforme seu visual", "experiência única", "realce sua beleza", "no mundo atual", "descubra os segredos", "no universo da beleza", "eleve sua autoestima", "cabelos dos sonhos" ou "revolucione".
4. RESTRIÇÃO DO SALÃO: NUNCA cite noivas, dia da noiva, pré-wedding, sobrancelhas ou micropigmentação.
5. TÍTULO CURTO E LIMPO: "titulo" deve ter entre 36 e 54 caracteres (sem "| IZ Hair" no final).
6. ESTRUTURA RICA EM HTML: Use <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong> e inclua ao menos 1 tabela HTML comparativa (<table><thead>...<tbody>...) ou checklist prático numerado.
7. LINKAGEM INTERNA CONTEXTUAL OBRIGATÓRIA: Insira naturalmente dentro de parágrafos do "conteudo_html" pelo menos 2 links internos válidos apontando para "${servicoAlvo.href}" e outra página relevante da lista permitida:
   - /mechas-loiros-bh/
   - /morena-iluminada-bh/
   - /coloracao-ruivos-bh/
   - /corte-escova-bh/
   - /alinhamento-tratamentos-bh/
   - /tricologia-bh/
   - /maquiagem-bh/
   - /unhas-em-gel-bh/
8. CONTEXTO LOCAL ORGÂNICO: Mencione de forma natural Belo Horizonte, clima seco/rotina da Centro-Sul (Funcionários, Savassi, Lourdes, Serra) e o atendimento na Rua Piauí, 1285.
9. Inclua 4 perguntas e respostas reais no array "faqs" para gerar Schema FAQPage.
10. Nunca invente preços ou promoções.

Responda EXCLUSIVAMENTE com um JSON válido neste formato:
{
  "titulo": "Título técnico e limpo (36 a 54 caracteres)",
  "slug": "url-amigavel-limpa-sem-acentos",
  "meta_description": "Descrição técnica entre 125 e 152 caracteres mencionando o IZ Hair Concept no Funcionários, BH",
  "resumo_direto": "Resposta direta e objetiva em 45-65 palavras",
  "conteudo_html": "<h2>...</h2><p>...</p>...",
  "faqs": [
    { "pergunta": "...", "resposta": "..." }
  ]
}
`;

  return await chamarGemini(promptArtigo);
}

function montarPostsRelacionados(pautas, slugAtual) {
  const outros = pautas
    .filter(p => p.status === 'publicado' && p.slug && p.slug !== slugAtual)
    .sort((a, b) => new Date(b.data) - new Date(a.data))
    .slice(0, 3);
  if (outros.length === 0) return '';
  const servico = escolherPaginaServico(slugAtual);
  const itens = outros
    .map(p => `        <li><a href="/blog/${p.slug}.html">${p.titulo} →</a></li>`)
    .join('\n');
  return `<section class="relacionados" aria-label="Artigos relacionados">
      <h2>Continue lendo no Blog</h2>
      <ul>
        <li><a href="${servico.href}">${servico.label} →</a></li>
${itens}
      </ul>
    </section>`;
}

function limparArquivosAntigos(pautas) {
  const arquivosPermitidos = new Set([
    'index.html',
    'template-post.html',
    'pautas.json',
    ...pautas
      .filter(p => p.status === 'publicado' && p.slug)
      .map(p => `${p.slug}.html`)
  ]);

  const arquivosNaPasta = fs.readdirSync('./blog');
  for (const arquivo of arquivosNaPasta) {
    if (arquivo.endsWith('.html') && !arquivosPermitidos.has(arquivo)) {
      fs.unlinkSync(`./blog/${arquivo}`);
      console.log(`Arquivo antigo removido: ./blog/${arquivo}`);
    }
  }
}

function atualizarIndiceESitemap(pautas) {
  const publicados = pautas
    .filter(p => p.status === 'publicado')
    .sort((a, b) => new Date(b.data) - new Date(a.data));

  const cardsHtml = publicados.map(post => `
    <article class="post-card">
      <time datetime="${post.data}">${formatarDataBR(post.data)}</time>
      <h2><a href="/blog/${post.slug}.html">${post.titulo}</a></h2>
      <p>${post.resumo || ''}</p>
      <a href="/blog/${post.slug}.html" class="ler-mais">Ler guia completo →</a>
    </article>
  `).join('\n');

  const indexHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="icon" type="image/png" href="/favicon.png?v=2">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <title>Blog de Cuidados Capilares e Tricologia | IZ Hair Concept BH</title>
  <meta name="description" content="Guias técnicos de mechas, loiros, coloração, tricologia, alinhamento sem formol, corte, maquiagem e unhas por Izabella Miranda no Funcionários, BH.">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${DOMAIN}/blog/">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${DOMAIN}/blog/">
  <meta property="og:title" content="Blog de Cuidados Capilares e Tricologia | IZ Hair Concept BH">
  <meta property="og:description" content="Guias práticos preparados por Izabella Miranda e equipe no bairro Funcionários, Belo Horizonte.">
  <meta property="og:image" content="${DOMAIN}/images/og-image.jpg">
  <meta property="og:locale" content="pt_BR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${DOMAIN}/images/og-image.jpg">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Blog",
    "name": "Blog IZ Hair Concept",
    "url": "${DOMAIN}/blog/",
    "description": "Guias técnicos de mechas, loiros, coloração, tricologia, alinhamento sem formol, corte e unhas em Belo Horizonte.",
    "inLanguage": "pt-BR",
    "publisher": {
      "@type": ["BeautySalon", "HairSalon"],
      "@id": "${DOMAIN}/#salon",
      "name": "IZ Hair Concept by Izabella Miranda",
      "url": "${DOMAIN}/",
      "logo": {
        "@type": "ImageObject",
        "url": "${DOMAIN}/images/logo-iz-hair.png"
      },
      "telephone": "+55-31-99255-5714",
      "priceRange": "$$",
      "aggregateRating": {
        "@type": "AggregateRating",
        "ratingValue": "5.0",
        "reviewCount": "52",
        "bestRating": "5",
        "worstRating": "1"
      },
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "Rua Piauí, 1285 - Funcionários",
        "addressLocality": "Belo Horizonte",
        "addressRegion": "MG",
        "postalCode": "30150-323",
        "addressCountry": "BR"
      },
      "areaServed": [
        { "@type": "Place", "name": "Funcionários, Belo Horizonte - MG" },
        { "@type": "Place", "name": "Savassi, Belo Horizonte - MG" },
        { "@type": "Place", "name": "Lourdes, Belo Horizonte - MG" },
        { "@type": "Place", "name": "Serra, Belo Horizonte - MG" },
        { "@type": "City", "name": "Belo Horizonte" }
      ],
      "openingHoursSpecification": [
        {
          "@type": "OpeningHoursSpecification",
          "dayOfWeek": ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
          "opens": "09:00",
          "closes": "19:00"
        }
      ]
    }
  }
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=Jost:wght@300;400;500;600&display=swap" rel="stylesheet">

  <!-- Google Tag / GA4 + Google Ads -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-ZLC9N89TR8"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-ZLC9N89TR8');
    gtag('config', 'AW-18556249023');
  </script>

  <style>
    :root {
      --gold: #C9A96E;
      --gold-light: #E8D5B0;
      --gold-dark: #A07840;
      --cream: #FAF7F2;
      --warm-white: #F5F0E8;
      --charcoal: #1A1714;
      --mid: #3D3530;
      --muted: #8A7D72;
      --border: rgba(201,169,110,0.25);
      --ff-display: 'Cormorant Garamond', Georgia, serif;
      --ff-body: 'Jost', sans-serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      background-color: var(--charcoal);
      color: var(--cream);
      font-family: var(--ff-body);
      line-height: 1.7;
      font-weight: 300;
    }

    .topbar {
      border-bottom: 1px solid var(--border);
      padding: 1.5rem 5%;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 1rem;
    }

    .brand {
      text-decoration: none;
      color: var(--gold);
      font-family: var(--ff-display);
      font-size: 1.9rem;
      letter-spacing: 0.15em;
      font-weight: 600;
      line-height: 1;
    }

    .brand span {
      display: block;
      font-family: var(--ff-body);
      font-size: 0.6rem;
      letter-spacing: 0.28em;
      color: var(--muted);
      margin-top: 4px;
    }

    .topbar a.voltar {
      color: var(--warm-white);
      text-decoration: none;
      font-size: 0.8rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      transition: color 0.3s;
    }

    .topbar a.voltar:hover { color: var(--gold); }

    .hero-blog {
      text-align: center;
      padding: 3.5rem 1.5rem 2.5rem;
      max-width: 760px;
      margin: 0 auto;
    }

    .hero-blog h1 {
      font-family: var(--ff-display);
      font-size: clamp(2.3rem, 5vw, 3.2rem);
      color: var(--gold);
      font-weight: 600;
      margin-bottom: 0.75rem;
    }

    .hero-blog p {
      color: var(--muted);
      font-size: 1rem;
    }

    .servicos-strip {
      max-width: 960px;
      margin: 0 auto 2rem;
      padding: 0 1.5rem;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.6rem;
    }
    .servicos-strip a {
      border: 1px solid var(--border);
      color: var(--gold-light);
      text-decoration: none;
      font-size: 0.76rem;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      padding: 0.45rem 0.9rem;
      border-radius: 999px;
      transition: border-color 0.2s, background 0.2s;
    }
    .servicos-strip a:hover { border-color: var(--gold); background: rgba(201,169,110,0.12); }

    .lista-posts {
      max-width: 960px;
      margin: 1rem auto 4rem;
      padding: 0 1.5rem;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 1.75rem;
    }

    .post-card {
      background-color: rgba(61, 53, 48, 0.3);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.75rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: transform 0.25s, border-color 0.25s;
    }

    .post-card:hover {
      transform: translateY(-4px);
      border-color: var(--gold);
    }

    .post-card time {
      color: var(--gold);
      font-size: 0.75rem;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      margin-bottom: 0.6rem;
      display: block;
    }

    .post-card h2 {
      font-family: var(--ff-display);
      font-size: 1.6rem;
      line-height: 1.25;
      margin-bottom: 0.85rem;
      font-weight: 600;
    }

    .post-card h2 a {
      color: var(--cream);
      text-decoration: none;
      transition: color 0.3s;
    }

    .post-card h2 a:hover { color: var(--gold-light); }

    .post-card p {
      color: var(--muted);
      font-size: 0.9rem;
      margin-bottom: 1.4rem;
    }

    .ler-mais {
      color: var(--gold);
      text-decoration: none;
      font-size: 0.8rem;
      font-weight: 500;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }

    .ler-mais:hover { color: var(--gold-light); }

    footer {
      border-top: 1px solid var(--border);
      text-align: center;
      padding: 2rem 1rem;
      color: var(--muted);
      font-size: 0.8rem;
    }
  </style>
</head>
<body>
  <div class="topbar">
    <a href="/" class="brand">IZ<span>HAIR CONCEPT • BY IZABELLA MIRANDA</span></a>
    <a href="/" class="voltar">← Voltar para o site</a>
  </div>

  <header class="hero-blog">
    <h1>Blog IZ Hair Concept</h1>
    <p>Guias técnicos de beleza, saúde capilar, colorimetria e cuidados no bairro Funcionários, Belo Horizonte.</p>
  </header>

  <nav class="servicos-strip" aria-label="Páginas de serviços">
    <a href="/mechas-loiros-bh/">Mechas &amp; Loiros</a>
    <a href="/morena-iluminada-bh/">Morena Iluminada</a>
    <a href="/coloracao-ruivos-bh/">Coloração &amp; Ruivos</a>
    <a href="/corte-escova-bh/">Corte &amp; Escova</a>
    <a href="/alinhamento-tratamentos-bh/">Alinhamento Sem Formol</a>
    <a href="/tricologia-bh/">Tricologia &amp; Terapia Capilar</a>
    <a href="/maquiagem-bh/">Maquiagem</a>
    <a href="/unhas-em-gel-bh/">Unhas em Gel</a>
  </nav>

  <main class="lista-posts">
    ${cardsHtml || '<p>Em breve novos artigos.</p>'}
  </main>

  <footer>
    <p>IZ Hair Concept by Izabella Miranda — Rua Piauí, 1285 - Funcionários, Belo Horizonte - MG · CEP 30150-323 · ★ 5,0 no Google (52 avaliações)</p>
  </footer>
</body>
</html>`;

  fs.writeFileSync('./blog/index.html', indexHtml, 'utf-8');
  console.log('blog/index.html atualizado.');

  const dataHoje = new Date().toISOString().split('T')[0];

  const paginasFixas = [
    { loc: `${DOMAIN}/`, lastmod: dataHoje, priority: '1.0' },
    { loc: `${DOMAIN}/mechas-loiros-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/morena-iluminada-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/coloracao-ruivos-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/corte-escova-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/alinhamento-tratamentos-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/tricologia-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/maquiagem-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/unhas-em-gel-bh/`, lastmod: dataHoje, priority: '0.9' },
    { loc: `${DOMAIN}/blog/`, lastmod: dataHoje, priority: '0.8' }
  ];

  const urlsArtigos = publicados.map(post => ({
    loc: `${DOMAIN}/blog/${post.slug}.html`,
    lastmod: post.data,
    priority: '0.7'
  }));

  const todasUrls = [...paginasFixas, ...urlsArtigos];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${todasUrls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

  fs.writeFileSync('./sitemap.xml', sitemapXml, 'utf-8');
  console.log(`sitemap.xml atualizado com ${todasUrls.length} URLs.`);
}

async function main() {
  try {
    if (!fs.existsSync(PAUTAS_PATH) || !fs.existsSync(TEMPLATE_PATH)) {
      throw new Error('Arquivos blog/pautas.json ou blog/template-post.html não encontrados.');
    }

    const pautas = JSON.parse(fs.readFileSync(PAUTAS_PATH, 'utf-8'));

    if (process.argv.includes('--rebuild-index')) {
      limparArquivosAntigos(pautas);
      atualizarIndiceESitemap(pautas);
      console.log('Índice e sitemap reconstruídos com sucesso!');
      return;
    }

    if (!API_KEY) {
      throw new Error('A variável de ambiente GEMINI_API_KEY não está definida.');
    }
    let proxima = pautas.find(p => p.status === 'pendente');

    if (!proxima) {
      console.log('Fila inicial concluída. Gerando nova pauta inédita via Gemini...');
      proxima = await gerarNovaPautaInedita(pautas);
      pautas.push(proxima);
      console.log(`Nova pauta criada (#${proxima.id}): "${proxima.tema}"`);
    }

    console.log(`Gerando artigo para pauta #${proxima.id}: "${proxima.tema}"...`);
    const artigo = await gerarArtigo(proxima);
    const slugFinal = sanitizarSlug(artigo.slug || proxima.keyword);
    const dataIso = new Date().toISOString().split('T')[0];
    const tituloLimpo = String(artigo.titulo || proxima.tema).replace(/\s*\|\s*iz\s+hair.*$/i, '').trim();
    const titleTag = montarTitleTag(tituloLimpo);
    const capa = escolherCapaParaPost(`${slugFinal} ${tituloLimpo} ${proxima.keyword}`, tituloLimpo);

    let html = fs.readFileSync(TEMPLATE_PATH, 'utf-8');
    const faqSchema = montarFaqSchema(artigo.faqs);

    html = html
      .replaceAll('{{TITLE_TAG}}', titleTag)
      .replaceAll('{{TITULO}}', tituloLimpo)
      .replaceAll('{{META_DESCRIPTION}}', artigo.meta_description)
      .replaceAll('{{SLUG}}', slugFinal)
      .replaceAll('{{DATA_ISO}}', dataIso)
      .replaceAll('{{COVER_WEBP}}', capa.webp)
      .replaceAll('{{COVER_JPG}}', capa.jpg)
      .replaceAll('{{COVER_ALT}}', capa.alt)
      .replaceAll('{{COVER_CAPTION}}', capa.caption)
      .replaceAll('{{RESUMO_DIRETO}}', artigo.resumo_direto)
      .replaceAll('{{CONTEUDO_HTML}}', artigo.conteudo_html)
      .replaceAll('{{SCHEMA_FAQ}}', faqSchema)
      .replaceAll('{{POSTS_RELACIONADOS}}', montarPostsRelacionados(pautas, slugFinal));

    const caminhoArtigo = `./blog/${slugFinal}.html`;
    fs.writeFileSync(caminhoArtigo, html, 'utf-8');
    console.log(`Artigo salvo em: ${caminhoArtigo}`);

    proxima.status = 'publicado';
    proxima.slug = slugFinal;
    proxima.titulo = tituloLimpo;
    proxima.resumo = artigo.resumo_direto;
    proxima.data = dataIso;
    fs.writeFileSync(PAUTAS_PATH, JSON.stringify(pautas, null, 2), 'utf-8');

    limparArquivosAntigos(pautas);
    atualizarIndiceESitemap(pautas);
    console.log('Processo concluído com sucesso!');
  } catch (erro) {
    console.error('Falha na execução do gerador:', erro.message);
    process.exit(1);
  }
}

main();
