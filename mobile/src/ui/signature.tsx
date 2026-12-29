import { couleurs, tailles } from "@/ui/theme";
import { useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Path } from "react-native-svg";

type SvgAvecImage = Svg & { toDataURL: (rappel: (base64: string) => void) => void };

/** Dessin → PNG en base64 dans le navigateur (le téléphone, lui, le fait avec react-native-svg). */
function versPngWeb(traits: string[], largeur: number, hauteur: number) {
  return new Promise<string | null>((resolve) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}"><rect width="100%" height="100%" fill="#fff"/>${traits
      .map((d) => `<path d="${d}" stroke="#1D2939" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`)
      .join("")}</svg>`;
    const image = new window.Image();
    image.onload = () => {
      const toile = document.createElement("canvas");
      toile.width = largeur;
      toile.height = hauteur;
      toile.getContext("2d")?.drawImage(image, 0, 0);
      resolve(toile.toDataURL("image/png").split(",")[1] ?? null);
    };
    image.onerror = () => resolve(null);
    image.src = `data:image/svg+xml;base64,${btoa(svg)}`;
  });
}

/**
 * Signature du réceptionnaire sur l'écran (cahier, 3.7) : il signe avec le
 * doigt ; l'image (PNG) accompagne la livraison comme preuve.
 */
export function Signature({ libelle, effacer, onChange }: { libelle: string; effacer: string; onChange: (png: string | null) => void }) {
  const [traits, setTraits] = useState<string[]>([]);
  const courant = useRef("");
  const tous = useRef<string[]>([]);
  const taille = useRef({ largeur: 300, hauteur: 180 });
  const svg = useRef<SvgAvecImage | null>(null);

  const exporter = () => {
    if (tous.current.length === 0) return onChange(null);
    if (Platform.OS === "web") void versPngWeb(tous.current, taille.current.largeur, taille.current.hauteur).then(onChange);
    else svg.current?.toDataURL((base64) => onChange(base64));
  };

  const geste = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        courant.current = `M${x.toFixed(1)},${y.toFixed(1)}`;
        setTraits([...tous.current, courant.current]);
      },
      onPanResponderMove: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        courant.current += ` L${x.toFixed(1)},${y.toFixed(1)}`;
        setTraits([...tous.current, courant.current]);
      },
      onPanResponderRelease: () => {
        tous.current = [...tous.current, courant.current];
        courant.current = "";
        setTraits(tous.current);
        exporter();
      },
    }),
  ).current;

  const mesurer = (e: LayoutChangeEvent) => {
    taille.current = { largeur: Math.round(e.nativeEvent.layout.width), hauteur: Math.round(e.nativeEvent.layout.height) };
  };

  return (
    <View style={styles.bloc}>
      <View style={styles.entete}>
        <Text style={styles.libelle}>{libelle}</Text>
        {traits.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tous.current = [];
              setTraits([]);
              onChange(null);
            }}
          >
            <Text style={styles.effacer}>{effacer}</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.zone} onLayout={mesurer} {...geste.panHandlers}>
        <Svg ref={(r) => void (svg.current = r as SvgAvecImage | null)} width="100%" height="100%">
          {traits.map((d, i) => (
            <Path key={i} d={d} stroke={couleurs.texte} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: 6 },
  entete: { flexDirection: "row", justifyContent: "space-between" },
  libelle: { fontSize: tailles.petit, fontWeight: "600", color: couleurs.texte },
  effacer: { fontSize: tailles.petit, fontWeight: "700", color: couleurs.marque },
  zone: { height: 180, borderWidth: 2, borderStyle: "dashed", borderColor: couleurs.bordure, borderRadius: tailles.arrondi, backgroundColor: "#fff" },
});
