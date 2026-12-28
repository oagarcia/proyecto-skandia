const ALLOWED_HOSTS = ['news.google.com', 'finance.yahoo.com'];

// Optional "!", a label without inner brackets, and a target with at most one level of parentheses
const MARKDOWN_LINK = /(!?)\[((?:\\.|[^[\]\\])*)\]\(((?:<[^>]*>|\([^()]*\)|[^()])*)\)/g;
const ID_GROUP = /\[\s*N\d+(?:\s*,\s*N\d+)*\s*\]/g;
const AUTOLINK = /<(?:https?|ircs?|mailto|xmpp):[^>]*>/gi;
const REFERENCE_DEFINITION = /^[ \t>]*\[[^\]]+\]:\s*<?(?:[a-z][\w+.-]*:)?\/\/.*$/gim;

// Private characters that mark our own links while the untrusted ones are removed
const MARK = /\uE000(\d+)\uE001/g;
const mark = (index: number) => `\uE000${index}\uE001`;
const removeMarks = (text: string) => text.replace(/[\uE000\uE001]/g, '');

/** Removing a link can form a new one, so it repeats until nothing changes. */
function untilStable(text: string, change: (text: string) => string): string {
    let previous;
    do {
        previous = text;
        text = change(text);
    } while (text !== previous);
    return text;
}

/** Replaces the news links with [N1], [N2]..., so the model does not have to copy URLs. */
export function extractLinks(text: string): { text: string; links: string[] } {
    const links: string[] = [];
    // 🛡️ SENTINEL: The news are external. Links to other hosts (phishing) and forged identifiers are removed.
    const marked = untilStable(removeMarks(text), current => current
        .replace(MARKDOWN_LINK, (_match, image: string, label: string, target: string) => {
            const url = image ? null : parseNewsUrl(target);
            if (!url) return label;
            if (!links.includes(url)) links.push(url);
            return mark(links.indexOf(url));
        })
        .replace(ID_GROUP, ''));
    return { text: marked.replace(MARK, (_match, index: string) => `[N${Number(index) + 1}]`), links };
}

function parseNewsUrl(target: string): string | null {
    const url = target.trim();
    try {
        const { protocol, hostname, username, port } = new URL(url);
        if (protocol !== 'https:' || !ALLOWED_HOSTS.includes(hostname) || username || port || /[\s<>]/.test(url)) return null;
        return url.replace(/\(/g, '%28').replace(/\)/g, '%29');
    } catch {
        return null;
    }
}

/** Replaces the identifiers in the model's answer with the real links. */
export function restoreLinks(analysis: string, links: string[]): string {
    const markIds = (ids: string) => (ids.match(/\d+/g) ?? [])
        .map(id => Number(id) - 1)
        .filter(index => index in links)
        .map(mark)
        .join(' ');

    // 🛡️ SENTINEL: A malicious news item could ask the model to insert a link, or an image that leaks data.
    // Only the links that this code extracted are shown.
    const marked = untilStable(removeMarks(analysis), current => current
        .replace(MARKDOWN_LINK, (_match, image: string, label: string) =>
            (!image && /^\s*N\d+(?:\s*,\s*N\d+)*\s*$/.test(label) ? markIds(label) : label))
        .replace(AUTOLINK, '')
        .replace(REFERENCE_DEFINITION, '')
        .replace(ID_GROUP, markIds));

    return marked
        .replace(/\]\(/g, '] (') // Breaks any link that the pattern above does not cover, such as nested labels
        .replace(MARK, (_match, index: string) => `[Fuente Noticia](${links[Number(index)]})`);
}
