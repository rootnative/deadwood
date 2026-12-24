import Ionicons from '@expo/vector-icons/Ionicons'
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons'
import { type ComponentType, useState } from 'react'
import { Button, Image, Text, View } from 'react-native'

import logoA from './generated/a/logo.png'
import logoB from './generated/b/logo.png'
import photo from './generated/photo.png'
import table from './generated/table.json'

/** Each part of this screen is a finding that `check.mjs` expects. */
export default function App() {
  const [Lazy, setLazy] = useState<ComponentType | null>(null)
  const load = async () => {
    const module = await import('./Lazy')
    setLazy(() => module.default)
  }
  return (
    <View>
      <Ionicons name="home" size={24} />
      <MaterialDesignIcons name="magnify" size={24} />
      <Image source={logoA} />
      <Image source={logoB} />
      <Image source={photo} />
      <Text>{Object.keys(table).length}</Text>
      <Button title="Load" onPress={load} />
      {Lazy ? <Lazy /> : null}
    </View>
  )
}
