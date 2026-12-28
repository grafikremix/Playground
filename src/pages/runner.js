import { boot } from '../boot.js'
import { mount } from '../specimens/runner.js'
import { mount as mountOriginal } from '../specimens/runner.original.js'

boot('runner', { edit: mount, original: mountOriginal })
