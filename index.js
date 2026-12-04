
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs/promises');
const path = require('path');

const URL = 'https://mostolesemplea.es/';

function normalizarClave(texto) {
    return texto
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
}

function limpiarDescripcion(texto) {
    return texto
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function parsearValorDetalle(clave, valor) {
    if (clave === 'numero_de_plazas_a_cubrir' && /^\d+$/.test(valor)) {
        return Number(valor);
    }
    return valor;
}

async function obtenerOfertas() {
    try {
        // 1. Petición HTTP con cabeceras y timeout
        const respuesta = await axios.get(URL, {
            timeout: 10000,
            headers: {
                'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language': 'es-ES,es;q=0.9',
            },
        });

        // 2. Cargar HTML
        const $ = cheerio.load(respuesta.data);

        // 3. Seleccionar tarjetas
        const tarjetas = $('.grid-cards-item');

        console.log('Ofertas encontradas:', tarjetas.length);

        // 4. Array donde almacenaremos las ofertas
        const ofertas = [];

        // 5. Recorrer todas las tarjetas
        tarjetas.each((i, elemento) => {
            const tarjeta = $(elemento);

            const enlace = tarjeta.find('a[href]').first().attr('href') || '';
            const urlOferta = enlace ? new URL(enlace, URL).href : null;

            // 6. Crear objeto de oferta
            const oferta = {
                titulo: tarjeta.find('.card-oferta--title').text().trim(),
                referencia: tarjeta
                    .find('.card-oferta--id span')
                    .text()
                    .replace(/^REF:\s*/i, '')
                    .trim(),
                descripcion: limpiarDescripcion(
                    tarjeta.find('.card-oferta--description').text()
                ),
                url: urlOferta,
                detalles: {},
            };

            // 7. Extraer campos adicionales
            tarjeta.find('.card-oferta--body-content strong').each((j, el) => {
                const etiquetaRaw = $(el).text().replace(/:\s*$/, '').trim();
                if (!etiquetaRaw) return;

                const clave = normalizarClave(etiquetaRaw);
                const parrafo = $(el).closest('p');

                let valor = parrafo.next('p').text().trim();
                if (!valor && parrafo.length) {
                    const textoCompleto = parrafo.text().trim();
                    const idx = textoCompleto.indexOf(':');
                    valor = idx !== -1 ? textoCompleto.slice(idx + 1).trim() : '';
                }

                if (clave) {
                    oferta.detalles[clave] = parsearValorDetalle(clave, valor);
                }
            });

            // 8. Añadir oferta al array
            ofertas.push(oferta);
        });

        // 9. Guardar JSON y mostrar resultados
        const rutaSalida = path.join(__dirname, 'ofertas.json');
        await fs.writeFile(rutaSalida, JSON.stringify(ofertas, null, 4), 'utf8');

        console.log('\nTotal de ofertas extraídas:', ofertas.length);
        console.log('Archivo guardado en:', rutaSalida);

        if (ofertas.length > 0) {
            console.log('\nPRIMERA OFERTA:');
            console.log(JSON.stringify(ofertas[0], null, 4));

            console.log('\nÚLTIMA OFERTA:');
            console.log(JSON.stringify(ofertas[ofertas.length - 1], null, 4));
        }

        return ofertas;
    } catch (error) {
        console.error('Error:', error.message);
        return [];
    }
}

obtenerOfertas();