'use strict';

function cleanText(str) {
  return String(str || '').replace(/\s+/g, ' ').trim();
}

function slugify(str) {
  return cleanText(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function inferEducationLevel(text) {
  const t = text.toLowerCase();
  if (/\b(phd|doctoral|post[- ]?doctoral|pdf|jrf|srf|faculty fellowship)\b/.test(t)) return 'PhD';
  if (/\b(post\s*graduate|post-graduate|pg|m\.sc|m\.tech|master)\b/.test(t)) return 'PG';
  if (/\b(under\s*graduate|under-graduate|ug|college and university|technical degree|b\.sc|b\.tech)\b/.test(t)) {
    return 'UG';
  }
  if (/\b(diploma)\b/.test(t)) return 'Diploma';
  if (/\b(pre[- ]?matric|post[- ]?matric|school|class|means cum merit|nmms)\b/.test(t)) return 'School';
  return 'All';
}

function inferDiscipline(text) {
  const t = text.toLowerCase();
  if (/\b(technical|aicte|engineering|pragati|saksham|swanath)\b/.test(t)) return 'Engineering & Technical';
  if (/\b(medical|clinical|biomedical|icmr|mbbs|bds|health)\b/.test(t)) return 'Medical & Health Sciences';
  if (/\b(agriculture|icar|krishi)\b/.test(t)) return 'Agriculture & Allied Sciences';
  if (/\b(inspire|science|renewable energy|statistical)\b/.test(t)) return 'Science & Research';
  return 'All';
}

function inferRegion(text) {
  const t = text.toLowerCase();
  if (/\b(jammu\s*(?:&|and)\s*kashmir|ladakh)\b/.test(t)) return 'Jammu & Kashmir and Ladakh';
  if (/\b(ner|north\s*east|north eastern)\b/.test(t)) return 'North East India (NER)';
  return 'All India';
}

function inferNoticeType(text) {
  const t = text.toLowerCase();
  if (/\b(fellowship|jrf|srf|post[- ]?doctoral)\b/.test(t)) return 'fellowship';
  if (/\b(grant|research support)\b/.test(t)) return 'grant';
  return 'scholarship';
}

module.exports = {
  cleanText,
  slugify,
  inferEducationLevel,
  inferDiscipline,
  inferRegion,
  inferNoticeType,
};
