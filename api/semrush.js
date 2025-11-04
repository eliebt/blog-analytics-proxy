export default async function handler(req, res) {
  // Enable CORS for monday.com
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url, analysisType = 'url_metrics' } = req.body;
  
  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    // Your SEMrush API key from environment variable
    const SEMRUSH_API_KEY = process.env.SEMRUSH_API_KEY;
    
    if (!SEMRUSH_API_KEY) {
      return res.status(500).json({ error: 'API key not configured' });
    }

    // Build SEMrush API request
    const params = new URLSearchParams({
      key: SEMRUSH_API_KEY,
      type: analysisType,
      url: url,
      export_columns: 'url,title,meta_description,h1,h2,keywords_density,text_ratio,internal_links_count,external_links_count,page_size,load_time',
      database: 'us',
    });

    const semrushUrl = `https://api.semrush.com/?${params}`;
    
    console.log('Calling SEMrush API for:', url);
    
    const response = await fetch(semrushUrl);
    const data = await response.text();
    
    // Parse CSV response
    const parsed = parseCSVToJSON(data);
    
    if (parsed.length === 0 || data.includes('ERROR')) {
      return res.status(400).json({
        success: false,
        error: data.includes('ERROR') ? data : 'No data returned from SEMrush',
        url: url
      });
    }
    
    // Calculate SEO scores
    const analysis = calculateSEOScores(parsed[0]);
    
    return res.status(200).json({
      success: true,
      url: url,
      data: analysis,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('SEMrush API Error:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

// Helper: Parse CSV to JSON
function parseCSVToJSON(csv) {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return [];
  
  const headers = lines[0].split(';');
  const result = [];
  
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const obj = {};
    const currentLine = lines[i].split(';');
    
    headers.forEach((header, index) => {
      obj[header.trim()] = currentLine[index]?.trim() || '';
    });
    
    result.push(obj);
  }
  
  return result;
}

// Helper: Calculate SEO Scores
function calculateSEOScores(data) {
  let onPageScore = 0;
  let technicalScore = 0;
  
  // On-Page SEO (0-50 points)
  if (data.title && data.title.length >= 30 && data.title.length <= 60) onPageScore += 10;
  if (data.meta_description && data.meta_description.length >= 120) onPageScore += 10;
  if (data.h1) onPageScore += 10;
  if (data.h2 && parseInt(data.h2) > 0) onPageScore += 10;
  if (data.keywords_density && parseFloat(data.keywords_density) > 0) onPageScore += 10;
  
  // Technical SEO (0-50 points)
  const loadTime = parseFloat(data.load_time) || 999;
  if (loadTime < 3) technicalScore += 15;
  else if (loadTime < 5) technicalScore += 10;
  else if (loadTime < 7) technicalScore += 5;
  
  const textRatio = parseFloat(data.text_ratio) || 0;
  if (textRatio > 15) technicalScore += 10;
  else if (textRatio > 10) technicalScore += 5;
  
  const internalLinks = parseInt(data.internal_links_count) || 0;
  if (internalLinks >= 5) technicalScore += 10;
  else if (internalLinks >= 2) technicalScore += 5;
  
  const externalLinks = parseInt(data.external_links_count) || 0;
  if (externalLinks >= 2 && externalLinks <= 10) technicalScore += 10;
  else if (externalLinks >= 1) technicalScore += 5;
  
  const pageSize = parseInt(data.page_size) || 999999;
  if (pageSize < 500) technicalScore += 5;
  
  const totalScore = onPageScore + technicalScore;
  
  return {
    overall: totalScore,
    onPage: onPageScore,
    technical: technicalScore,
    details: {
      title: {
        value: data.title || 'Not found',
        length: data.title?.length || 0,
        status: data.title && data.title.length >= 30 && data.title.length <= 60 ? 'good' : 'needs-work'
      },
      metaDescription: {
        value: data.meta_description || 'Not found',
        length: data.meta_description?.length || 0,
        status: data.meta_description && data.meta_description.length >= 120 ? 'good' : 'needs-work'
      },
      h1: {
        value: data.h1 || 'Not found',
        status: data.h1 ? 'good' : 'missing'
      },
      h2Count: parseInt(data.h2) || 0,
      internalLinks: internalLinks,
      externalLinks: externalLinks,
      loadTime: loadTime,
      pageSize: pageSize,
      textRatio: textRatio,
      keywordsDensity: parseFloat(data.keywords_density) || 0,
    }
  };
}