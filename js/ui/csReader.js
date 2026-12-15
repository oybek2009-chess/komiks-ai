// Rows of the KOMIKS KO'RINISHI section "O'QISH" (the reader screen). b(control, hint) -> row.
import { READER } from '../core/moreopts.js';
import { seg, slider, toggle } from './csControls.js';

export function readerRows(b, at) {
  return [
    b(seg("Sahifa o'tishi", [['none', "Yo'q"], ['slide', 'Surilish'], ['fade', 'Xiralashish']], ...at('reader', 'transition')), "O'quvchida sahifa almashganda qanday animatsiya bo'lishi (Harakatni kamaytirish yoqilgan bo'lsa animatsiya bo'lmaydi)"),
    b(seg("O'quvchi foni", [['black', 'Qora'], ['page', 'Sahifa rangi'], ['blur', 'Xira sahifa']], ...at('reader', 'background')), "Sahifa atrofidagi fon: qora, sahifa fon rangi yoki sahifaning o'zi xiralashtirilgan holda"),
    b(toggle("Avtomatik varaqlash", ...at('reader', 'autoplay')), "Sahifalar har N soniyada o'zi almashadi; istalgan tugma yoki teginish to'xtatadi"),
    b(slider('Varaqlash oralig\'i', READER.autoplay, 's', ...at('reader', 'autoplaySecs')), 'Avtomatik varaqlashda bir sahifa necha soniya turadi (3-20)'),
    b(toggle("Sahifa raqamini ko'rsatish", ...at('reader', 'pageNumbers')), "O'quvchi pastida \"3 / 12\" ko'rinishida joriy sahifa raqami"),
  ];
}
