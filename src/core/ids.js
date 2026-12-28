/** Nové ID ve stejném tvaru, jaký zapisoval iPhone (velká písmena). */
export const newId = () => crypto.randomUUID().toUpperCase();
