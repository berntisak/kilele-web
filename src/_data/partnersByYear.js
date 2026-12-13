require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

module.exports = async function () {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabase = createClient(baseUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLIC_KEY);
  const { data: festivals, error } = await supabase.from('festivals').select('id, year');
  if (error) throw new Error(`Error fetching festival editions: ${error.message}`);

  const editions = await Promise.all(festivals.map(async ({ id, year }) => {
    const { data, error } = await supabase.rpc('public_partners', { p_festival_id: id });
    if (error) throw new Error(`Error fetching partners for ${year}: ${error.message}`);
    const partners = data.map(partner => ({
      name: partner.name,
      group: partner.partner_group,
      url: partner.website,
      logo: partner.logo_path
        ? `${baseUrl}/storage/v1/object/public/partner-logos/${partner.logo_path.split('/').map(encodeURIComponent).join('/')}`
        : null,
    }));
    return [year, partners];
  }));
  return Object.fromEntries(editions);
};
